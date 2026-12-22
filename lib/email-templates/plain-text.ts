// Strip HTML to clean plain text for multipart email (avoids MIME_HTML_ONLY spam flag)
export function htmlToPlainText(html: string): string {
  return html
    // Only the downlevel-HIDDEN conditional (`<!--[if mso]> … <![endif]-->`,
    // Outlook's VML button) is dropped. The downlevel-REVEALED form
    // (`<!--[if !mso]><!--> <a …> <!--<![endif]-->`) wraps the REAL button
    // every other client renders: the old catch-all regex swallowed it too,
    // so the text part of a shell-based email lost its CTA label AND URL
    // (found 28/08). Its two marker comments fall to the generic tag strip.
    .replace(/<!--\[if\s+(?!!)[^\]]*\]>[\s\S]*?<!\[endif\]-->/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    // Head-only metadata: the <title> carries the SUBJECT, which the mail
    // header already prints — keeping it opened every text part with the line
    // the reader has just read.
    .replace(/<title[^>]*>[\s\S]*?<\/title>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    // A cell boundary is a space, not a paragraph: « Total | 210 EUR » must
    // stay on one line (review 28/08).
    .replace(/\s*<\/td>\s*/gi, ' ')
    .replace(/<\/(?:p|h[1-6]|tr|li|div)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '  • ')
    // Keep the DESTINATION of http(s) links: since the sober templates stopped
    // spelling URLs out in the visible copy, stripping tags silently produced
    // a text part with no way to act (an activation email whose text version
    // had no activation link — found 27/08). "label : URL", or the bare URL
    // when the label is the URL itself. Anchors (#) and mailto: keep label-only.
    .replace(/<a\s[^>]*href=(["'])(https?:[^"']+)\1[^>]*>([\s\S]*?)<\/a>/gi, (_, _q: string, href: string, label: string) => {
      const text = label.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      // Neutral separator: « label : url » is French punctuation, and this
      // runs for all five locales.
      return !text || text === href ? href : `${text} — ${href}`;
    })
    .replace(/<[^>]+>/g, '')
    // Decode the entities escapeHtml (lib/email-templates/escape-html.ts) can
    // emit — &quot; and &#39; included — plus the hex forms an upstream
    // sanitizer may leave (&#x27; / &#x2F;). ORDER MATTERS: every non-ampersand
    // entity is decoded FIRST and &amp; is decoded LAST, so an ampersand
    // restored from &amp; is never re-read as the start of another entity
    // (a user who literally types "&lt;b&gt;" is escaped to "&amp;lt;b&amp;gt;"
    // and must come back as the literal "&lt;b&gt;", not as "<b>").
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#x2F;/gi, '/')
    .replace(/&#8226;/g, '•')
    .replace(/&#8209;/g, '-')
    // Any remaining numeric entity, decoded generically. The named list above
    // only ever grew one entity at a time, so a new one in a template (the
    // minus sign of "−30 %") shipped to inboxes as literal "&#8722;30 %" in
    // the plain-text part — visible in text-only clients and to screen readers.
    .replace(/&#(\d{2,5});/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, '&')
    .replace(/\n\s*\n/g, '\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/^ +/gm, '')
    .trim();
}

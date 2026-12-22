/**
 * Sanitize a free-text field at WRITE time: trim, and neutralize control /
 * format characters (newlines, tabs, zero-width, bidi overrides) by mapping
 * them to a single space. HTML is NOT escaped here — escaping belongs at the
 * OUTPUT boundary, done once by the sink that actually emits HTML (React
 * auto-escaping, escapeHtml in the mail templates, serializeJsonLd). Escaping
 * at input too produced a double pass: an apostrophe was stored as `&#x27;`
 * and re-escaped at render, corrupting 100% of French names, the Stripe
 * billing address and every support message. Store the real text; escape it
 * where it is rendered.
 */
export function sanitizeInput(input: string): string {
  // Neutralize control / format characters (zero-width joiners, bidi
  // overrides, stray control bytes) by mapping them to a space — but KEEP the
  // newline and tab a multi-line contact message or bug description relies on
  // (the mail template turns each \n into <br>). Whitespace runs are NOT
  // collapsed, so the text is stored as the user typed it minus the trim.
  return input
    .replace(/[\p{Cc}\p{Cf}]/gu, (ch) => (ch === '\n' || ch === '\t' ? ch : ' '))
    .trim();
}

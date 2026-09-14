// Validation rules for forms
// All error messages return translation keys (e.g. 'validation.nameMinLength')
// Components must use t(errorKey) to display the translated message

export interface ValidationResult {
  isValid: boolean;
  message?: string;
}

export interface PasswordValidation {
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
  isValid: boolean;
}

/**
 * Validate name (min 2 characters, only letters, spaces, hyphens)
 */
export function validateName(name: string): ValidationResult {
  const trimmed = name.trim();

  if (trimmed.length < 2) {
    return { isValid: false, message: "nameMinLength" };
  }

  if (trimmed.length > 50) {
    return { isValid: false, message: "nameTooLong" };
  }

  // Only letters, spaces, hyphens, apostrophes
  // Must stay identical to the copy in lib/schemas.ts: this one lights the
  // form green, that one decides the 400. Both apostrophes — phone keyboards
  // type the typographic ’ (U+2019).
  const nameRegex = /^[a-zA-ZÀ-ÿ\s'’-]+$/;
  if (!nameRegex.test(trimmed)) {
    return { isValid: false, message: "nameOnlyLetters" };
  }

  return { isValid: true };
}

/**
 * Validate email format
 */
export function validateEmail(email: string): ValidationResult {
  const trimmed = email.trim().toLowerCase();

  if (trimmed.length === 0) {
    return { isValid: false, message: "emailRequired" };
  }

  // RFC 5322 simplified regex
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(trimmed)) {
    return { isValid: false, message: "emailFormatInvalid" };
  }

  if (trimmed.length > 100) {
    return { isValid: false, message: "emailTooLong" };
  }

  return { isValid: true };
}

/**
 * Validate company name (optional but if provided, min 2 characters)
 */
export function validateCompanyName(companyName: string): ValidationResult {
  const trimmed = companyName.trim();

  // Optional field
  if (trimmed.length === 0) {
    return { isValid: true };
  }

  if (trimmed.length < 2) {
    return { isValid: false, message: "companyMinLength" };
  }

  if (trimmed.length > 100) {
    return { isValid: false, message: "companyTooLong" };
  }

  return { isValid: true };
}

/**
 * Validate password strength
 */
export function validatePassword(password: string): PasswordValidation {
  const minLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);

  const isValid = minLength && hasUppercase && hasLowercase && hasNumber;

  return {
    minLength,
    hasUppercase,
    hasLowercase,
    hasNumber,
    isValid
  };
}

/**
 * Live-validate a decimal text field (weights, ages…): format only.
 * Empty input is VALID here — requiredness belongs to submit-time checks,
 * a field must not scream while the user simply hasn't typed yet.
 * Accepts French and English decimal separators ("12,5" / "12.5").
 */
export function validateDecimalField(raw: string): ValidationResult {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { isValid: true };
  }
  const normalized = trimmed.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return { isValid: false, message: 'numberInvalid' };
  }
  if (Number(normalized) <= 0) {
    return { isValid: false, message: 'numberPositive' };
  }
  return { isValid: true };
}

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

/**
 * Collapse a free-text field (comment, ingredient wish) to a single clean line.
 * Control/format chars — including newlines and tabs — are mapped to a SPACE
 * (not deleted) so words on adjacent lines never fuse ("a\nb" -> "a b", not
 * "ab"), then runs of whitespace collapse and the result is trimmed.
 */
export function normalizeFreeText(input: string): string {
  return input
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalize email and its IDN domain without changing the physical inbox.
 */
export function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  const separator = normalized.lastIndexOf('@');
  const domain = normalized.slice(separator + 1);
  if (separator < 1 || !/^[\p{L}\p{M}\p{N}.-]+$/u.test(domain)) return normalized;
  try {
    // URL applies IDNA in both browsers and Node, including fullwidth aliases.
    return `${normalized.slice(0, separator)}@${new URL(`http://${domain}`).hostname}`;
  } catch {
    return normalized;
  }
}

/**
 * Validate address line (min 5 characters for a valid address)
 */
export function validateAddress(address: string): ValidationResult {
  const trimmed = address.trim();

  if (trimmed.length === 0) {
    return { isValid: false, message: "addressRequired" };
  }

  if (trimmed.length < 5) {
    return { isValid: false, message: "addressMinLength" };
  }

  if (trimmed.length > 200) {
    return { isValid: false, message: "addressTooLong" };
  }

  return { isValid: true };
}

/**
 * Validate postal code — accepts international formats (FR, UK, DE, NL, etc.)
 * Min 2 chars, max 10 chars, alphanumeric with optional spaces and hyphens
 */
export function validatePostalCode(postalCode: string): ValidationResult {
  const trimmed = postalCode.trim();

  if (trimmed.length === 0) {
    return { isValid: false, message: "postalCodeRequired" };
  }

  // International postal code: 2–10 alphanumeric chars (spaces and hyphens allowed)
  if (!/^[A-Z0-9][A-Z0-9\s\-]{1,9}$/i.test(trimmed)) {
    return { isValid: false, message: "postalCodeInvalid" };
  }

  return { isValid: true };
}

/**
 * Validate city name (min 2 characters, only letters and common punctuation)
 */
export function validateCity(city: string): ValidationResult {
  const trimmed = city.trim();

  if (trimmed.length === 0) {
    return { isValid: false, message: "cityRequired" };
  }

  if (trimmed.length < 2) {
    return { isValid: false, message: "cityMinLength" };
  }

  if (trimmed.length > 100) {
    return { isValid: false, message: "cityTooLong" };
  }

  // Only letters, spaces, hyphens, apostrophes (handles French city names like Saint-Etienne)
  const cityRegex = /^[a-zA-ZÀ-ÿ\s'-]+$/;
  if (!cityRegex.test(trimmed)) {
    return { isValid: false, message: "cityOnlyLetters" };
  }

  return { isValid: true };
}

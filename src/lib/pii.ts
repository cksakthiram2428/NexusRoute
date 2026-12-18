import type { PrivacyCategory, PrivacyGuardResult } from '../types/router';

export type PiiPatternType = 'ssn' | 'email' | 'phone';

export interface PiiCounts {
  ssn: number;
  email: number;
  phone: number;
  total: number;
}

export interface PiiMatchSummary {
  type: PiiPatternType;
  token: string;
  preview: string;
}

export interface PiiDetectionReport {
  hasPii: boolean;
  ssns: string[];
  emails: string[];
  phones: string[];
  counts: PiiCounts;
}

export interface AnonymizePiiOptions {
  /** Custom token prefixes, defaults to SSN / EMAIL / PHONE */
  prefixMap?: Partial<Record<PiiPatternType, string>>;
  /** Optional resolver (e.g. persistent SQLite token vault on server) */
  resolveToken?: (type: PiiPatternType, originalValue: string) => string;
  /** Toggle individual pattern categories (all true by default) */
  patterns?: Partial<Record<PiiPatternType, boolean>>;
}

export interface AnonymizedPiiResult {
  originalLength: number;
  sanitizedText: string;
  tokenMap: Record<string, string>;
  counts: PiiCounts;
  hasPii: boolean;
  wasRedacted: boolean;
  matches: PiiMatchSummary[];
}

export const SSN_REGEX_SOURCE = String.raw`\b\d{3}[-\s]\d{2}[-\s]\d{4}\b|\b(?:ssn|social\s+security(?:\s+number)?)[:\s#-]*\d{9}\b`;
export const EMAIL_REGEX_SOURCE = String.raw`\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b`;
export const PHONE_REGEX_SOURCE = String.raw`(?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)[\s.-]?\d{3}[\s.-]?\d{4}|\b\d{3}[-.]\d{3}[-.]\d{4}\b|\b\d{5}[\s.-]\d{5}\b|\+\d{1,3}[\s.-]\d{4,5}[\s.-]?\d{4,6}\b|\b[6-9]\d{9}\b|\b555\d{7}\b)`;

const DEFAULT_PREFIX_MAP: Record<PiiPatternType, string> = {
  ssn: 'SSN',
  email: 'EMAIL',
  phone: 'PHONE',
};

function deterministicShortHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const part1 = h1.toString(16).toUpperCase().padStart(8, '0').slice(0, 4);
  const part2 = h2.toString(16).toUpperCase().padStart(8, '0').slice(0, 2);
  return `${part1}${part2}`;
}

function maskPreview(type: PiiPatternType, value: string): string {
  if (type === 'email') {
    const [local, domain] = value.split('@');
    if (!domain) return '***@***';
    return `${(local || '').slice(0, 1)}***@${domain}`;
  }
  if (type === 'ssn') {
    return `***-**-${value.slice(-4)}`;
  }
  return `***-${value.replace(/\D/g, '').slice(-4) || '****'}`;
}

export function buildDefaultPiiToken(
  type: PiiPatternType,
  originalValue: string,
  prefixMap?: Partial<Record<PiiPatternType, string>>
): string {
  const prefix = prefixMap?.[type] || DEFAULT_PREFIX_MAP[type];
  return `[${prefix}_${deterministicShortHash(`${type}:${originalValue}`)}]`;
}

function createPatternRegex(type: PiiPatternType): RegExp {
  switch (type) {
    case 'ssn':
      return new RegExp(SSN_REGEX_SOURCE, 'gi');
    case 'email':
      return new RegExp(EMAIL_REGEX_SOURCE, 'g');
    case 'phone':
      return new RegExp(PHONE_REGEX_SOURCE, 'g');
  }
}

export function anonymizePiiText(
  text: string,
  options: AnonymizePiiOptions = {}
): AnonymizedPiiResult {
  if (!text) {
    return {
      originalLength: 0,
      sanitizedText: '',
      tokenMap: {},
      counts: { ssn: 0, email: 0, phone: 0, total: 0 },
      hasPii: false,
      wasRedacted: false,
      matches: [],
    };
  }

  const enabled = {
    ssn: options.patterns?.ssn ?? true,
    email: options.patterns?.email ?? true,
    phone: options.patterns?.phone ?? true,
  };

  let sanitized = text;
  const tokenMap: Record<string, string> = {};
  const matches: PiiMatchSummary[] = [];
  const counts: PiiCounts = { ssn: 0, email: 0, phone: 0, total: 0 };

  const applyMask = (type: PiiPatternType) => {
    if (!enabled[type]) return;
    const regex = createPatternRegex(type);
    sanitized = sanitized.replace(regex, (rawMatch) => {
      const token = options.resolveToken
        ? options.resolveToken(type, rawMatch)
        : buildDefaultPiiToken(type, rawMatch, options.prefixMap);

      tokenMap[token] = rawMatch;
      counts[type] += 1;
      counts.total += 1;
      matches.push({
        type,
        token,
        preview: maskPreview(type, rawMatch),
      });
      return token;
    });
  };

  applyMask('ssn');
  applyMask('email');
  applyMask('phone');

  return {
    originalLength: text.length,
    sanitizedText: sanitized,
    tokenMap,
    counts,
    hasPii: counts.total > 0,
    wasRedacted: counts.total > 0 && sanitized !== text,
    matches,
  };
}

export function detectPiiPatterns(text: string): PiiDetectionReport {
  if (!text) {
    return {
      hasPii: false,
      ssns: [],
      emails: [],
      phones: [],
      counts: { ssn: 0, email: 0, phone: 0, total: 0 },
    };
  }

  const ssns: string[] = [];
  const emails: string[] = [];
  const phones: string[] = [];

  let cursor = text.replace(createPatternRegex('ssn'), (m) => {
    ssns.push(m);
    return '[__SSN__]';
  });
  cursor = cursor.replace(createPatternRegex('email'), (m) => {
    emails.push(m);
    return '[__EMAIL__]';
  });
  cursor.replace(createPatternRegex('phone'), (m) => {
    phones.push(m);
    return '[__PHONE__]';
  });

  const total = ssns.length + emails.length + phones.length;
  return {
    hasPii: total > 0,
    ssns,
    emails,
    phones,
    counts: {
      ssn: ssns.length,
      email: emails.length,
      phone: phones.length,
      total,
    },
  };
}

export function rehydratePiiText(text: string, tokenMap: Record<string, string>): string {
  if (!text || !tokenMap) return text;
  let restored = text;
  for (const [token, original] of Object.entries(tokenMap)) {
    if (token && original !== undefined) {
      restored = restored.split(token).join(original);
    }
  }
  return restored;
}

export function preprocessForIndexing(
  fileContent: string,
  options?: AnonymizePiiOptions
): AnonymizedPiiResult {
  return anonymizePiiText(fileContent, options);
}

export function preprocessForCloudInference(
  payload: string,
  options?: AnonymizePiiOptions
): AnonymizedPiiResult {
  return anonymizePiiText(payload, options);
}

/**
 * Luhn checksum validator for avoiding false positives on random 13-19 digit strings.
 */
export function passesLuhnCheck(digitsOnly: string): boolean {
  if (digitsOnly.length < 13 || digitsOnly.length > 19) return false;
  let sum = 0;
  let doubleNext = false;
  for (let i = digitsOnly.length - 1; i >= 0; i--) {
    let d = Number(digitsOnly[i]);
    if (Number.isNaN(d)) return false;
    if (doubleNext) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    doubleNext = !doubleNext;
  }
  return sum % 10 === 0;
}

const API_KEY_PATTERNS: RegExp[] = [
  /\bAIza[0-9A-Za-z_-]{30,45}\b/g, // Google / Gemini API key
  /\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{20,}\b/g, // OpenAI / Anthropic / Stripe secret keys
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, // GitHub PATs
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS Access Key ID
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g, // Slack tokens
  /\b(?:api[_-]?key|secret[_-]?key|client[_-]?secret|private[_-]?key)\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{8,}["']?/gi,
];

const PASSWORD_PATTERNS: RegExp[] = [
  /\b(?:password|passwd|pwd|passphrase|db_pass|sql_password)\s*[:=]\s*["']?[^\s"';,]{4,}["']?/gi,
  /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s/]+:[^@\s]+@[^\s]+/gi,
];

const AUTH_TOKEN_PATTERNS: RegExp[] = [
  /\bBearer\s+[A-Za-z0-9\-._~+/]+=*\b/gi,
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, // JWT
  /-----BEGIN\s+(?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END\s+(?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
  /\b(?:auth[_-]?token|session[_-]?token|access[_-]?token|refresh[_-]?token)\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{10,}["']?/gi,
];

const FINANCIAL_PATTERNS: RegExp[] = [
  /\b[A-Z]{2}\d{2}[A-Z0-9]{11,26}\b/g, // IBAN
  /\b(?:routing(?:\s+number)?|aba|swift|iban|bank\s+account)\s*[:=#-]?\s*[A-Z0-9-]{6,24}\b/gi,
];

const MEDICAL_PHI_REGEX =
  /\b(?:hipaa|patient\s+(?:medical\s+record|chart|id|name)|mrn[:\s#-]*\d+|healthid|hid-\d+|icd-?10|diagnosis\s*:|prescription\s*:|lab\s+result\s*:|medical\s+history)\b/i;

const CONFIDENTIAL_BUSINESS_REGEX =
  /\b(?:confidential|strictly\s+confidential|non-disclosure|nda\b|trade\s+secret|proprietary\s+(?:data|formula|source|roadmap)|internal\s+only|do\s+not\s+send\s+to\s+cloud|zero[- ]egress|classified\b|payroll\s+ledger|executive\s+compensation)\b/i;

const PASSPORT_DL_REGEX =
  /\b(?:passport(?:\s*(?:no|number|#))?|driver['’]?s?\s+license(?:\s*(?:no|number|#))?)\s*[:=#-]?\s*[A-Z0-9-]{6,14}\b/gi;

/**
 * Full Zero-Egress Privacy Guard evaluator.
 * Detects PII, secrets, API keys, passwords, auth tokens, Luhn-verified credit cards,
 * financial IDs, medical PHI, and confidential business records.
 */
export function evaluatePrivacyGuard(
  text: string,
  options: { privacyStrictLocal?: boolean } = {}
): PrivacyGuardResult {
  if (!text) {
    return {
      sensitive: Boolean(options.privacyStrictLocal),
      riskLevel: options.privacyStrictLocal ? 'low' : 'none',
      categories: [],
      reasons: options.privacyStrictLocal ? ['Global strict Zero-Egress policy enabled'] : [],
      blockedCloud: Boolean(options.privacyStrictLocal),
      redactedText: '',
      detectedCount: 0,
    };
  }

  const categories = new Set<PrivacyCategory>();
  const reasons: string[] = [];
  let redacted = text;
  let detectedCount = 0;

  // 1. Secrets & API keys
  for (const pat of API_KEY_PATTERNS) {
    const re = new RegExp(pat.source, pat.flags);
    redacted = redacted.replace(re, () => {
      categories.add('secret_api_key');
      detectedCount += 1;
      return '[REDACTED_API_KEY]';
    });
  }
  if (categories.has('secret_api_key')) {
    reasons.push('Detected API key or secret credential pattern');
  }

  // 2. Passwords & DB connection strings
  for (const pat of PASSWORD_PATTERNS) {
    const re = new RegExp(pat.source, pat.flags);
    redacted = redacted.replace(re, () => {
      categories.add('password_credential');
      detectedCount += 1;
      return '[REDACTED_CREDENTIAL]';
    });
  }
  if (categories.has('password_credential')) {
    reasons.push('Detected plaintext password or credential URI');
  }

  // 3. Auth tokens / JWTs / Private key blocks
  for (const pat of AUTH_TOKEN_PATTERNS) {
    const re = new RegExp(pat.source, pat.flags);
    redacted = redacted.replace(re, () => {
      categories.add('auth_token');
      detectedCount += 1;
      return '[REDACTED_AUTH_TOKEN]';
    });
  }
  if (categories.has('auth_token')) {
    reasons.push('Detected Bearer/JWT authentication token or private key block');
  }

  // 4. Financial identifiers & Luhn-checked payment cards
  const cardCandidateRe = /\b(?:\d[ -]*?){13,19}\b/g;
  redacted = redacted.replace(cardCandidateRe, (match) => {
    const digits = match.replace(/\D/g, '');
    if (passesLuhnCheck(digits)) {
      categories.add('financial_identifier');
      detectedCount += 1;
      return `[REDACTED_CARD_${digits.slice(-4)}]`;
    }
    return match;
  });
  for (const pat of FINANCIAL_PATTERNS) {
    const re = new RegExp(pat.source, pat.flags);
    redacted = redacted.replace(re, () => {
      categories.add('financial_identifier');
      detectedCount += 1;
      return '[REDACTED_FINANCIAL_ID]';
    });
  }
  if (categories.has('financial_identifier')) {
    reasons.push('Detected payment card (Luhn-verified) or bank routing/IBAN identifier');
  }

  // 5. PII (SSN, Email, Phone, Passport/DL)
  const piiPrecheck = anonymizePiiText(redacted);
  if (piiPrecheck.hasPii) {
    redacted = piiPrecheck.sanitizedText;
    categories.add('pii');
    detectedCount += piiPrecheck.counts.total;
    const parts: string[] = [];
    if (piiPrecheck.counts.ssn > 0) parts.push(`${piiPrecheck.counts.ssn} SSN(s)`);
    if (piiPrecheck.counts.email > 0) parts.push(`${piiPrecheck.counts.email} email(s)`);
    if (piiPrecheck.counts.phone > 0) parts.push(`${piiPrecheck.counts.phone} phone(s)`);
    reasons.push(`Detected PII entities (${parts.join(', ')})`);
  }
  redacted = redacted.replace(PASSPORT_DL_REGEX, () => {
    categories.add('pii');
    detectedCount += 1;
    return '[REDACTED_GOV_ID]';
  });

  // 6. Medical / PHI
  if (MEDICAL_PHI_REGEX.test(text)) {
    categories.add('medical_phi');
    detectedCount += 1;
    reasons.push('Detected medical / HIPAA PHI record indicators');
  }

  // 7. Confidential business data
  if (CONFIDENTIAL_BUSINESS_REGEX.test(text)) {
    categories.add('confidential_business');
    detectedCount += 1;
    reasons.push('Detected confidential / NDA / zero-egress business classification');
  }

  if (options.privacyStrictLocal) {
    reasons.push('Global strict Zero-Egress local lock is enabled');
  }

  const sensitive = categories.size > 0 || Boolean(options.privacyStrictLocal);
  let riskLevel: PrivacyGuardResult['riskLevel'] = 'none';
  if (
    categories.has('secret_api_key') ||
    categories.has('password_credential') ||
    categories.has('auth_token') ||
    categories.has('financial_identifier') ||
    categories.has('medical_phi')
  ) {
    riskLevel = 'critical';
  } else if (categories.has('pii') || categories.has('confidential_business')) {
    riskLevel = 'high';
  } else if (options.privacyStrictLocal) {
    riskLevel = 'low';
  }

  return {
    sensitive,
    riskLevel,
    categories: Array.from(categories),
    reasons,
    blockedCloud: sensitive,
    redactedText: redacted,
    detectedCount,
  };
}

/**
 * Scrubs sensitive data from prompts/outputs before persisting to traces, analytics, or server logs.
 */
export function redactSensitiveForPersistence(text: string): {
  sanitized: string;
  wasRedacted: boolean;
  categories: PrivacyCategory[];
} {
  const guard = evaluatePrivacyGuard(text);
  const wasRedacted = guard.redactedText !== text;
  const sanitized =
    guard.sensitive && !wasRedacted && (guard.categories.includes('medical_phi') || guard.categories.includes('confidential_business'))
      ? `[CONFIDENTIAL PROMPT REDACTED — ${guard.categories.join(', ').toUpperCase()} | ${text.length} chars]`
      : guard.redactedText;

  return {
    sanitized,
    wasRedacted: wasRedacted || sanitized !== text,
    categories: guard.categories,
  };
}

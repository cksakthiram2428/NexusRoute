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

/**
 * Matches US Social Security Numbers (e.g., 123-45-6789, 123 45 6789, or labeled SSN: 123456789).
 */
export const SSN_REGEX_SOURCE = String.raw`\b\d{3}[-\s]\d{2}[-\s]\d{4}\b|\b(?:ssn|social\s+security(?:\s+number)?)[:\s#-]*\d{9}\b`;

/**
 * Matches standard email addresses.
 */
export const EMAIL_REGEX_SOURCE = String.raw`\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b`;

/**
 * Matches North American, international, and 10-digit mobile phone numbers while avoiding dates/scores.
 */
export const PHONE_REGEX_SOURCE = String.raw`(?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)[\s.-]?\d{3}[\s.-]?\d{4}|\b\d{3}[-.]\d{3}[-.]\d{4}\b|\b\d{5}[\s.-]\d{5}\b|\+\d{1,3}[\s.-]\d{4,5}[\s.-]?\d{4,6}\b|\b[6-9]\d{9}\b|\b555\d{7}\b)`;

const DEFAULT_PREFIX_MAP: Record<PiiPatternType, string> = {
  ssn: 'SSN',
  email: 'EMAIL',
  phone: 'PHONE',
};

/**
 * Browser- and Node-safe deterministic short hash (48-bit FNV-style hex)
 * so repeated identical PII values yield the exact same anonymization token.
 */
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

/**
 * Performs regex-based anonymization across SSNs, email addresses, and phone numbers.
 * Evaluates in strict precedence order (SSN -> Email -> Phone) so formatted SSNs are never misclassified as phone numbers.
 */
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

  // Precedence order prevents 9-digit SSNs from colliding with phone patterns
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

/**
 * Non-mutating scan returning matched SSN, email, and phone patterns in precedence order.
 */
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

  // Mask sequentially in a temporary string to guarantee zero double-counting between SSN and Phone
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

/**
 * Restores anonymized placeholder tokens back into authorized output text.
 */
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

/**
 * Pre-processing gate executed before file text or chunks are indexed into search/vector stores.
 */
export function preprocessForIndexing(
  fileContent: string,
  options?: AnonymizePiiOptions
): AnonymizedPiiResult {
  return anonymizePiiText(fileContent, options);
}

/**
 * Pre-processing gate executed before any prompt, passage, or query leaves the server for cloud inference.
 */
export function preprocessForCloudInference(
  payload: string,
  options?: AnonymizePiiOptions
): AnonymizedPiiResult {
  return anonymizePiiText(payload, options);
}

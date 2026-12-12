import crypto from 'crypto';
import { DocumentSensitivity, PiiEntitySummary } from '../types/router';
import {
  anonymizePiiText,
  detectPiiPatterns,
  PiiPatternType,
  rehydratePiiText,
} from '../lib/pii';
import { getVaultTokenByOriginal, saveVaultToken } from './db';

// Common college student roll numbers & employee IDs e.g. 22CS014, CS24B019, REG-1042, HID-4410
const ROLL_ID_RE = /\b(?:[A-Z]{2,5}[-]?\d{2,6}|\d{2}[A-Z]{2,4}\d{2,4}|STU-\d{3,6}|HID-\d{3,6})\b/g;

const SENSITIVE_HEADER_RE = /^(?:name|student(?:_?name)?|full_?name|roll(?:_?no|_?number|_?id)?|reg(?:_?no|_?number)?|id|student_?id|email|mail|phone|mobile|contact|ssn|address|dob|guardian|parent)$/i;
const NAME_HEADER_RE = /^(?:name|student(?:_?name)?|full_?name|faculty_?name|instructor)$/i;

export interface ScanResult {
  sensitivity: DocumentSensitivity;
  piiSummary: PiiEntitySummary;
  localLockRecommended: boolean;
}

export function scanTextSensitivity(text: string): ScanResult {
  const patternReport = detectPiiPatterns(text);
  const emails = patternReport.emails;
  const phones = patternReport.phones;
  const ssns = patternReport.ssns;
  const rollIds = text.match(ROLL_ID_RE) || [];
  const hasExplicitRecordCues = /\b(patient\s+name|student\s+name|ssn[:\s]|healthid|aadhaar|dob[:\s])\b/i.test(text);

  // Only treat capitalized two-word phrases as personal names when paired with real record identifiers
  let names = 0;
  if (hasExplicitRecordCues || rollIds.length > 0 || emails.length > 0 || ssns.length > 0) {
    const potentialNames = text.match(/\b[A-Z][a-z]{2,15}\s+[A-Z][a-z]{2,15}\b/g) || [];
    const ignoredTitles = /^(Academic Policy|Faculty Handbook|Leave Policy|Casual Leave|Medical Leave|Duty Leave|Course Mentor|Department Academic|Academic Advisor|Computer Science|Data Structures|Discrete Mathematics|Exam Schedule|Office Hours|Grade Distribution|Engineering Systems|Artificial Intelligence|Total Marks|Governance Policy|Remedial Cohort)$/i;
    names = potentialNames.filter((n) => !ignoredTitles.test(n)).length;
  }

  const totalEntities = emails.length + phones.length + ssns.length + rollIds.length + names;
  let sensitivity: DocumentSensitivity = 'public';
  if (
    ssns.length > 0 ||
    emails.length + phones.length + rollIds.length >= 2 ||
    (rollIds.length > 0 && /mark|score|grade|cgpa/i.test(text))
  ) {
    sensitivity = 'confidential_pii';
  } else if (totalEntities > 0 || hasExplicitRecordCues) {
    sensitivity = 'internal';
  }

  return {
    sensitivity,
    piiSummary: {
      names,
      rollIds: rollIds.length,
      emails: emails.length,
      phones: phones.length,
      ssns: ssns.length,
      academicRows: 0,
      flaggedColumns: [],
      totalEntities,
    },
    localLockRecommended: sensitivity === 'confidential_pii',
  };
}

export function scanRowsSensitivity(
  headers: string[],
  rows: Record<string, string | number>[]
): ScanResult {
  const flaggedColumns = headers.filter((h) => SENSITIVE_HEADER_RE.test(h.trim()));
  let names = 0;
  let rollIds = 0;
  let emails = 0;
  let phones = 0;
  let ssns = 0;

  for (const row of rows.slice(0, 500)) {
    for (const col of headers) {
      const val = String(row[col] ?? '').trim();
      if (!val) continue;
      const cellPatterns = detectPiiPatterns(val);
      if (NAME_HEADER_RE.test(col.trim())) {
        names++;
      } else if (/roll|reg|student_?id|\bid\b/i.test(col.trim())) {
        rollIds++;
      } else if (/email|mail/i.test(col.trim()) || cellPatterns.counts.email > 0) {
        emails += Math.max(1, cellPatterns.counts.email);
      } else if (/phone|mobile|contact/i.test(col.trim()) || cellPatterns.counts.phone > 0) {
        phones += Math.max(1, cellPatterns.counts.phone);
      } else if (cellPatterns.counts.ssn > 0) {
        ssns += cellPatterns.counts.ssn;
      }
    }
  }

  const academicRows = rows.length;
  const totalEntities = names + rollIds + emails + phones + ssns;
  const hasMarksColumns = headers.some((h) => /mark|score|grade|gpa|cgpa|math|science|cs|phy|chem|total|percent|attendance/i.test(h));

  let sensitivity: DocumentSensitivity = 'public';
  if (flaggedColumns.length > 0 && (hasMarksColumns || totalEntities > 0)) {
    sensitivity = 'confidential_pii';
  } else if (ssns > 0 || emails + phones >= 2) {
    sensitivity = 'confidential_pii';
  } else if (flaggedColumns.length > 0 || totalEntities > 0) {
    sensitivity = 'internal';
  }

  return {
    sensitivity,
    piiSummary: {
      names,
      rollIds,
      emails,
      phones,
      ssns,
      academicRows,
      flaggedColumns,
      totalEntities,
    },
    localLockRecommended: sensitivity === 'confidential_pii',
  };
}

export function anonymizeRows(
  headers: string[],
  rows: Record<string, string | number>[]
): { anonymizedRows: Record<string, string | number>[]; maskedCount: number } {
  let maskedCount = 0;
  const nameColSet = new Set(headers.filter((h) => NAME_HEADER_RE.test(h.trim())));
  const rollColSet = new Set(headers.filter((h) => /roll|reg|student_?id|^id$/i.test(h.trim())));
  const emailColSet = new Set(headers.filter((h) => /email|mail/i.test(h.trim())));
  const phoneColSet = new Set(headers.filter((h) => /phone|mobile|contact/i.test(h.trim())));

  const anonymizedRows = rows.map((row, idx) => {
    const out: Record<string, string | number> = { ...row };
    for (const col of headers) {
      const val = String(row[col] ?? '').trim();
      if (!val) continue;
      if (nameColSet.has(col)) {
        out[col] = `STUDENT_${String(idx + 1).padStart(2, '0')}`;
        maskedCount++;
      } else if (rollColSet.has(col)) {
        out[col] = `ROLL_${String(idx + 1).padStart(2, '0')}`;
        maskedCount++;
      } else if (emailColSet.has(col)) {
        out[col] = `student_${idx + 1}@redacted.local`;
        maskedCount++;
      } else if (phoneColSet.has(col)) {
        out[col] = `[PHONE_${String(idx + 1).padStart(2, '0')}]`;
        maskedCount++;
      } else {
        const scrubbed = anonymizePiiText(val);
        if (scrubbed.wasRedacted) {
          out[col] = scrubbed.sanitizedText;
          maskedCount += scrubbed.counts.total;
        }
      }
    }
    return out;
  });

  return { anonymizedRows, maskedCount };
}

function makeVaultToken(prefix: string, originalValue: string, entityType: string, documentId?: string): string {
  const existing = getVaultTokenByOriginal(originalValue);
  if (existing) return existing;
  const hash = crypto.createHash('sha256').update(originalValue).digest('hex').slice(0, 6).toUpperCase();
  const token = `[${prefix}_${hash}]`;
  saveVaultToken(token, originalValue, entityType, documentId);
  return token;
}

const VAULT_PREFIX: Record<PiiPatternType, string> = {
  ssn: 'SSN',
  email: 'EMAIL',
  phone: 'PHONE',
};

export function anonymizeTextWithVault(
  text: string,
  documentId?: string,
  knownNames: string[] = []
): { redactedText: string; tokenMap: Record<string, string>; maskedCount: number } {
  const basePass = anonymizePiiText(text, {
    resolveToken: (type, originalValue) =>
      makeVaultToken(VAULT_PREFIX[type], originalValue, type, documentId),
  });

  let redacted = basePass.sanitizedText;
  const tokenMap: Record<string, string> = { ...basePass.tokenMap };
  let maskedCount = basePass.counts.total;

  redacted = redacted.replace(ROLL_ID_RE, (match) => {
    const token = makeVaultToken('ROLL', match, 'roll_id', documentId);
    tokenMap[token] = match;
    maskedCount++;
    return token;
  });

  // Also replace known student/person names extracted from uploaded tables
  for (const name of knownNames) {
    const clean = name.trim();
    if (clean.length < 3) continue;
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nameRe = new RegExp(`\\b${escaped}\\b`, 'gi');
    if (nameRe.test(redacted)) {
      const token = makeVaultToken('STUDENT', clean, 'name', documentId);
      tokenMap[token] = clean;
      redacted = redacted.replace(nameRe, () => {
        maskedCount++;
        return token;
      });
    }
  }

  return { redactedText: redacted, tokenMap, maskedCount };
}

export function rehydrateText(text: string, tokenMap: Record<string, string>): string {
  return rehydratePiiText(text, tokenMap);
}

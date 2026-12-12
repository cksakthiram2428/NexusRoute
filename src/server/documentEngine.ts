import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { GoogleGenAI } from '@google/genai';
import {
  NumericColumnStat,
  RetrievedChunk,
  RoutingPolicyConfig,
  ScoreBucket,
  SpreadsheetSummary,
  StudioDocument,
} from '../types/router';
import {
  ChunkRecord,
  getChunksByDocumentId,
  getDocumentByIdFromDb,
  storeUploadedDocument,
} from '../lib/db';
import {
  preprocessForCloudInference,
  preprocessForIndexing,
} from '../lib/pii';
import {
  anonymizeRows,
  anonymizeTextWithVault,
  scanRowsSensitivity,
  scanTextSensitivity,
} from './privacy';

function sanitizeFilename(rawName: string): string {
  const base = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  return base.slice(0, 120) || `document_${Date.now()}.txt`;
}

function detectFileType(filename: string): StudioDocument['fileType'] | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return 'xlsx';
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.txt') || lower.endsWith('.md')) return 'txt';
  return null;
}

export function computeSpreadsheetSummary(
  sheetName: string,
  sheetNames: string[],
  headers: string[],
  rawRows: Record<string, string | number>[],
  passThreshold = 50
): SpreadsheetSummary {
  const identifierColumns = headers.filter((h) =>
    /^(?:name|student(?:_?name)?|full_?name|roll(?:_?no|_?number|_?id)?|reg(?:_?no|_?number)?|id|student_?id|email|phone|section|department|batch)$/i.test(
      h.trim()
    )
  );

  // Detect numeric score columns
  const candidateNumericCols = headers.filter((h) => {
    if (identifierColumns.includes(h)) return false;
    let numericCount = 0;
    for (const r of rawRows.slice(0, 50)) {
      const val = Number(r[h]);
      if (r[h] !== '' && r[h] !== null && r[h] !== undefined && !Number.isNaN(val)) {
        numericCount++;
      }
    }
    return numericCount >= Math.max(1, Math.floor(Math.min(rawRows.length, 50) * 0.6));
  });

  const scoreColumns = candidateNumericCols.filter((c) => !/^(?:attendance|year|semester|age)$/i.test(c.trim()));
  const effectiveScoreCols = scoreColumns.length > 0 ? scoreColumns : candidateNumericCols;

  const columnStats: NumericColumnStat[] = effectiveScoreCols.map((col) => {
    const vals = rawRows
      .map((r) => Number(r[col]))
      .filter((n) => !Number.isNaN(n))
      .sort((a, b) => a - b);

    const count = vals.length;
    const sum = vals.reduce((a, b) => a + b, 0);
    const mean = count > 0 ? Number((sum / count).toFixed(2)) : 0;
    const min = count > 0 ? vals[0] : 0;
    const max = count > 0 ? vals[count - 1] : 0;
    const median =
      count === 0
        ? 0
        : count % 2 === 1
        ? vals[Math.floor(count / 2)]
        : Number(((vals[count / 2 - 1] + vals[count / 2]) / 2).toFixed(2));
    const passCount = vals.filter((v) => v >= passThreshold).length;
    const passRatePercent = count > 0 ? Number(((passCount / count) * 100).toFixed(1)) : 0;

    return {
      column: col,
      count,
      mean,
      min,
      max,
      median,
      passCount,
      passRatePercent,
    };
  });

  // Compute row-level overall averages & at-risk count
  const rowAverages: number[] = [];
  let atRiskCount = 0;
  let totalPassRows = 0;

  for (const row of rawRows) {
    const scores = effectiveScoreCols
      .map((col) => Number(row[col]))
      .filter((n) => !Number.isNaN(n));
    if (scores.length > 0) {
      const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
      rowAverages.push(avg);
      const failedAny = scores.some((s) => s < passThreshold);
      if (avg < passThreshold || failedAny) {
        atRiskCount++;
      }
      if (!failedAny) {
        totalPassRows++;
      }
    }
  }

  const overallMeanScore =
    rowAverages.length > 0
      ? Number((rowAverages.reduce((a, b) => a + b, 0) / rowAverages.length).toFixed(1))
      : 0;
  const overallPassRatePercent =
    rawRows.length > 0 ? Number(((totalPassRows / rawRows.length) * 100).toFixed(1)) : 0;

  const distributionBuckets: ScoreBucket[] = [
    { range: '0-39', count: rowAverages.filter((s) => s < 40).length },
    { range: '40-59', count: rowAverages.filter((s) => s >= 40 && s < 60).length },
    { range: '60-74', count: rowAverages.filter((s) => s >= 60 && s < 75).length },
    { range: '75-89', count: rowAverages.filter((s) => s >= 75 && s < 90).length },
    { range: '90-100', count: rowAverages.filter((s) => s >= 90).length },
  ];

  const { anonymizedRows } = anonymizeRows(headers, rawRows);

  return {
    sheetName,
    sheetNames,
    headers,
    rowCount: rawRows.length,
    passThreshold,
    scoreColumns: effectiveScoreCols,
    identifierColumns,
    overallMeanScore,
    overallPassRatePercent,
    atRiskCount,
    columnStats,
    distributionBuckets,
    anonymizedRows: anonymizedRows.slice(0, 150),
    rawRows: rawRows.slice(0, 150),
    computedAt: new Date().toISOString(),
  };
}

function splitIntoChunks(
  docId: string,
  fullText: string,
  knownNames: string[] = [],
  chunkSize = 720,
  overlap = 120
): ChunkRecord[] {
  const clean = fullText.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const chunks: ChunkRecord[] = [];
  let cursor = 0;
  let index = 0;

  while (cursor < clean.length) {
    let end = Math.min(clean.length, cursor + chunkSize);
    if (end < clean.length) {
      const nextBreak = clean.lastIndexOf('\n', end);
      const nextPeriod = clean.lastIndexOf('. ', end);
      const splitPoint = Math.max(nextBreak, nextPeriod);
      if (splitPoint > cursor + chunkSize * 0.45) {
        end = splitPoint + 1;
      }
    }

    const slice = clean.slice(cursor, end).trim();
    if (slice.length > 0) {
      const scan = scanTextSensitivity(slice);
      const preScrubbed = preprocessForIndexing(slice);
      const anonymized = anonymizeTextWithVault(preScrubbed.sanitizedText, docId, knownNames);
      const approxPage = Math.max(1, Math.floor(cursor / 1800) + 1);
      chunks.push({
        id: `${docId}-chunk-${index}`,
        documentId: docId,
        chunkIndex: index,
        locationLabel: `Section ${index + 1} · ~Page ${approxPage}`,
        content: slice,
        redactedContent: anonymized.redactedText,
        hasPii:
          scan.sensitivity === 'confidential_pii' ||
          preScrubbed.hasPii ||
          anonymized.maskedCount > 0,
      });
      index++;
    }

    if (end >= clean.length) break;
    cursor = Math.max(cursor + 1, end - overlap);
  }

  return chunks;
}

async function maybeComputeGeminiEmbeddings(
  ai: GoogleGenAI | null,
  chunks: ChunkRecord[],
  isLocalLocked: boolean
): Promise<boolean> {
  if (!ai || isLocalLocked || chunks.length === 0) return false;
  try {
    const batch = chunks.slice(0, 24);
    const result = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: batch.map((c) => preprocessForCloudInference(c.redactedContent).sanitizedText),
    });
    const embeddings = result.embeddings || [];
    let attached = false;
    embeddings.forEach((emb, i) => {
      if (emb.values && emb.values.length > 0 && batch[i]) {
        batch[i].embedding = emb.values;
        attached = true;
      }
    });
    return attached;
  } catch (err: any) {
    console.warn('Gemini embedding skipped (using local BM25 index):', err?.message || err);
    return false;
  }
}

export async function ingestUploadedBuffer(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  ai: GoogleGenAI | null;
  isSample?: boolean;
  customId?: string;
  anonymizeOnStore?: boolean;
}): Promise<StudioDocument> {
  const name = sanitizeFilename(params.originalName);
  const fileType = detectFileType(name);
  if (!fileType) {
    throw new Error('Unsupported file format. Upload .xlsx, .csv, .pdf, .docx, or .txt.');
  }

  const docId = params.customId || `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  if (fileType === 'xlsx' || fileType === 'csv') {
    const workbook = XLSX.read(params.buffer, { type: 'buffer' });
    const sheetNames = workbook.SheetNames;
    const primarySheetName = sheetNames[0];
    if (!primarySheetName) {
      throw new Error('Spreadsheet contains no readable worksheets.');
    }

    const worksheet = workbook.Sheets[primarySheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, string | number>>(worksheet, {
      defval: '',
    });

    if (rows.length === 0) {
      throw new Error('Spreadsheet worksheet has zero data rows.');
    }

    const headers = Object.keys(rows[0]);
    const sensitivityScan = scanRowsSensitivity(headers, rows);
    const sheetSummary = computeSpreadsheetSummary(primarySheetName, sheetNames, headers, rows, 50);

    // Extract known person names for vault redaction on text chunks
    const nameCol = headers.find((h) => /^(?:name|student(?:_?name)?|full_?name)$/i.test(h.trim()));
    const knownNames = nameCol ? rows.map((r) => String(r[nameCol] ?? '').trim()).filter(Boolean) : [];

    // Build searchable row-group chunks for RAG queries over the spreadsheet too
    const lines = rows.map((r, i) => `Row ${i + 1}: ` + headers.map((h) => `${h}=${r[h]}`).join(', '));
    const rawTextForChunks = lines.join('\n');
    const chunks = splitIntoChunks(
      docId,
      params.anonymizeOnStore ? preprocessForIndexing(rawTextForChunks).sanitizedText : rawTextForChunks,
      knownNames,
      850,
      100
    );

    const previewLines = [
      `Sheet "${primarySheetName}" · ${rows.length} rows · Columns: ${headers.join(', ')}`,
      `Mean Score: ${sheetSummary.overallMeanScore}% · Pass Rate: ${sheetSummary.overallPassRatePercent}% · At-Risk: ${sheetSummary.atRiskCount}`,
      ...lines.slice(0, 5),
    ];
    const safePreview = preprocessForIndexing(previewLines.join('\n')).sanitizedText;
    const storedSummary = params.anonymizeOnStore
      ? { ...sheetSummary, rawRows: sheetSummary.anonymizedRows }
      : sheetSummary;

    const doc: StudioDocument = {
      id: docId,
      name,
      fileType,
      mimeType: params.mimeType,
      sizeBytes: params.buffer.length,
      sensitivity: sensitivityScan.sensitivity,
      piiSummary: sensitivityScan.piiSummary,
      localLock: sensitivityScan.localLockRecommended,
      isSample: Boolean(params.isSample),
      pageOrRowCount: rows.length,
      chunkCount: chunks.length,
      hasEmbeddings: false,
      rawPreview: safePreview,
      sheetSummary: storedSummary,
      createdAt: new Date().toISOString(),
    };

    return storeUploadedDocument(doc, chunks);
  }

  // Document path: PDF / DOCX / TXT
  let extractedText = '';
  let pageCount = 1;

  if (fileType === 'pdf') {
    const parser = new PDFParse({ data: params.buffer });
    try {
      const parsed = await parser.getText();
      extractedText = (parsed.text || '').trim();
      pageCount = parsed.total || parsed.pages?.length || Math.max(1, Math.ceil(extractedText.length / 1800));
    } finally {
      await parser.destroy();
    }
  } else if (fileType === 'docx') {
    const parsed = await mammoth.extractRawText({ buffer: params.buffer });
    extractedText = (parsed.value || '').trim();
    pageCount = Math.max(1, Math.ceil(extractedText.length / 1800));
  } else {
    extractedText = params.buffer.toString('utf8').trim();
    pageCount = Math.max(1, Math.ceil(extractedText.length / 1800));
  }

  if (!extractedText) {
    throw new Error('No extractable text found in uploaded document.');
  }

  const sensitivityScan = scanTextSensitivity(extractedText);
  const preIndexResult = preprocessForIndexing(extractedText);
  const chunks = splitIntoChunks(
    docId,
    params.anonymizeOnStore ? preIndexResult.sanitizedText : extractedText
  );
  const hasEmbeddings = await maybeComputeGeminiEmbeddings(
    params.ai,
    chunks,
    sensitivityScan.localLockRecommended
  );

  const doc: StudioDocument = {
    id: docId,
    name,
    fileType,
    mimeType: params.mimeType,
    sizeBytes: params.buffer.length,
    sensitivity: sensitivityScan.sensitivity,
    piiSummary: sensitivityScan.piiSummary,
    localLock: sensitivityScan.localLockRecommended,
    isSample: Boolean(params.isSample),
    pageOrRowCount: pageCount,
    chunkCount: chunks.length,
    hasEmbeddings,
    rawPreview: preIndexResult.sanitizedText.slice(0, 600),
    createdAt: new Date().toISOString(),
  };

  return storeUploadedDocument(doc, chunks);
}

// --- Hybrid BM25 + Cosine Vector Retrieval ---

function tokenizeTerms(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export async function retrieveRelevantChunks(params: {
  documentId: string;
  query: string;
  topK?: number;
  ai: GoogleGenAI | null;
  allowCloudEmbedding: boolean;
}): Promise<RetrievedChunk[]> {
  const { documentId, query, topK = 4, ai, allowCloudEmbedding } = params;
  const doc = getDocumentByIdFromDb(documentId);
  const chunks = getChunksByDocumentId(documentId);
  if (!doc || chunks.length === 0) return [];

  const queryTerms = tokenizeTerms(query);
  let queryEmbedding: number[] | null = null;

  if (allowCloudEmbedding && doc.hasEmbeddings && !doc.localLock && ai) {
    try {
      const sanitizedQuery = preprocessForCloudInference(query).sanitizedText;
      const res = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: sanitizedQuery,
      });
      if (res.embeddings?.[0]?.values) {
        queryEmbedding = res.embeddings[0].values;
      }
    } catch {
      queryEmbedding = null;
    }
  }

  // BM25-inspired lexical scoring across all stored chunks
  const avgDocLen = chunks.reduce((acc, c) => acc + c.content.length, 0) / Math.max(1, chunks.length);
  const scored = chunks.map((c) => {
    const docText = c.content.toLowerCase();
    const docTerms = tokenizeTerms(c.content);
    const termFreq: Record<string, number> = {};
    for (const t of docTerms) {
      termFreq[t] = (termFreq[t] || 0) + 1;
    }

    let bm25 = 0;
    for (const qt of queryTerms) {
      const tf = termFreq[qt] || 0;
      if (tf > 0) {
        const k1 = 1.4;
        const b = 0.75;
        const norm = tf * (k1 + 1) / (tf + k1 * (1 - b + b * (c.content.length / Math.max(1, avgDocLen))));
        bm25 += norm;
      } else if (docText.includes(qt)) {
        bm25 += 0.35;
      }
    }

    // Normalize lexical score cleanly to 0..1
    const lexicalScore = queryTerms.length > 0 ? Math.min(1, bm25 / Math.max(1.8, queryTerms.length * 1.1)) : 0.25;

    let finalScore = lexicalScore;
    let method: RetrievedChunk['matchMethod'] = 'local_bm25';
    if (queryEmbedding && c.embedding) {
      const vecScore = Math.max(0, cosineSimilarity(queryEmbedding, c.embedding));
      finalScore = 0.65 * vecScore + 0.35 * lexicalScore;
      method = 'hybrid_embedding_bm25';
    }

    return {
      chunkId: c.id,
      documentId: c.documentId,
      chunkIndex: c.chunkIndex,
      locationLabel: c.locationLabel,
      content: c.content,
      redactedContent: c.redactedContent,
      hasPii: c.hasPii,
      similarityScore: Number(finalScore.toFixed(3)),
      matchMethod: method,
    };
  });

  scored.sort((a, b) => b.similarityScore - a.similarityScore);
  return scored.slice(0, topK);
}

// --- Bundled Workshop Sample Datasets (Generated Natively) ---

export function buildSampleStudentsWorkbookBuffer(): Buffer {
  const sampleStudents = [
    { Roll_No: '22CS001', Student_Name: 'Aarav Sharma', Section: 'CSE-A', Data_Structures: 88, Discrete_Math: 79, Operating_Systems: 84, AI_Foundations: 91, Attendance_Pct: 94 },
    { Roll_No: '22CS002', Student_Name: 'Diya Nair', Section: 'CSE-A', Data_Structures: 42, Discrete_Math: 36, Operating_Systems: 48, AI_Foundations: 54, Attendance_Pct: 71 },
    { Roll_No: '22CS003', Student_Name: 'Karthik Reddy', Section: 'CSE-A', Data_Structures: 74, Discrete_Math: 68, Operating_Systems: 72, AI_Foundations: 77, Attendance_Pct: 86 },
    { Roll_No: '22CS004', Student_Name: 'Meera Iyer', Section: 'CSE-A', Data_Structures: 95, Discrete_Math: 92, Operating_Systems: 91, AI_Foundations: 96, Attendance_Pct: 98 },
    { Roll_No: '22CS005', Student_Name: 'Rohan Verma', Section: 'CSE-A', Data_Structures: 38, Discrete_Math: 31, Operating_Systems: 44, AI_Foundations: 49, Attendance_Pct: 64 },
    { Roll_No: '22CS006', Student_Name: 'Sneha Kulkarni', Section: 'CSE-B', Data_Structures: 66, Discrete_Math: 47, Operating_Systems: 62, AI_Foundations: 71, Attendance_Pct: 82 },
    { Roll_No: '22CS007', Student_Name: 'Vikram Menon', Section: 'CSE-B', Data_Structures: 81, Discrete_Math: 74, Operating_Systems: 79, AI_Foundations: 85, Attendance_Pct: 90 },
    { Roll_No: '22CS008', Student_Name: 'Ananya Das', Section: 'CSE-B', Data_Structures: 49, Discrete_Math: 39, Operating_Systems: 52, AI_Foundations: 58, Attendance_Pct: 74 },
    { Roll_No: '22CS009', Student_Name: 'Pranav Joshi', Section: 'CSE-B', Data_Structures: 58, Discrete_Math: 44, Operating_Systems: 61, AI_Foundations: 65, Attendance_Pct: 79 },
    { Roll_No: '22CS010', Student_Name: 'Kavya Krishnan', Section: 'CSE-B', Data_Structures: 90, Discrete_Math: 86, Operating_Systems: 88, AI_Foundations: 92, Attendance_Pct: 96 },
    { Roll_No: '22CS011', Student_Name: 'Siddharth Rao', Section: 'CSE-A', Data_Structures: 34, Discrete_Math: 28, Operating_Systems: 41, AI_Foundations: 46, Attendance_Pct: 61 },
    { Roll_No: '22CS012', Student_Name: 'Nisha Thomas', Section: 'CSE-B', Data_Structures: 77, Discrete_Math: 63, Operating_Systems: 75, AI_Foundations: 80, Attendance_Pct: 88 },
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sampleStudents);
  XLSX.utils.book_append_sheet(wb, ws, 'Midterm_Marks_2026');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function buildSampleFacultyHandbookText(): string {
  return `INSTITUTE FACULTY HANDBOOK & ACADEMIC GOVERNANCE POLICY (2026 EDITION)

Section 1: Leave Policy & Academic Absence Rules
Full-time teaching faculty are entitled to 12 days of Casual Leave (CL) per academic year, accrued at 1 day per month. Casual Leave may not exceed 4 consecutive working days without Dean approval. Medical Leave (ML) allows up to 10 days per year with an accredited physician certificate submitted within 48 hours of return. Duty Leave (OD) is granted automatically for accredited conferences, FDP workshops, AICTE/NAAC accreditation audits, and external university examination duties when department lecture swap coverage is logged 72 hours in advance.

Section 2: Continuous Internal Assessment & Pass Thresholds
To pass any core engineering course, a student must achieve at least 50% overall (combined internal assessment + semester exam) and a minimum of 40% in the end-semester examination. Students scoring below 50% in Discrete Mathematics or Data Structures are automatically enrolled in the 4-week Peer & Faculty Remedial Cohort led by the Course Mentor.

Section 3: Attendance Condonation & Escalation
Students are expected to maintain at least 75% attendance per course. Students between 65% and 74% may apply for medical or co-curricular condonation through the Department Academic Advisor with supporting documentation. Attendance below 65% requires mandatory remedial bridge workshops before sitting for supplementary examinations.

Section 4: Student Data Privacy & AI Governance Policy
Faculty must never upload unredacted student names, Roll Numbers, contact emails, phone numbers, or individual examination marks to public external AI websites. When AI assistance is used for cohort grading analytics or remedial mentoring, student records must either be processed strictly on local institutional Open-Source LLM infrastructure (Ollama Edge Tier, zero external network egress) or anonymized server-side with reversible placeholder tokens prior to cloud inference.

Section 5: Multi-Agent Academic Intervention Workflow
Department Heads reviewing midterm marks follow a standardized three-step intervention protocol:
1. Cohort Analyst Review: Identify failing subjects, mean/median score gaps, and attendance correlations.
2. Academic Mentor Plan: Draft tailored practice problem sets, prerequisite refreshers, and 1-on-1 lab pairings for at-risk cohorts.
3. Schedule Allocation: Publish weekly remedial sessions in Tuesday/Thursday afternoon lab slots (15:30–17:00) without clashing with core electives.`;
}

export async function seedSampleDocuments(ai: GoogleGenAI | null) {
  // 1. Seed sample student marks Excel (.xlsx) - detected automatically as Confidential PII!
  const xlsxBuf = buildSampleStudentsWorkbookBuffer();
  await ingestUploadedBuffer({
    buffer: xlsxBuf,
    originalName: 'students_midterm_marks.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ai,
    isSample: true,
    customId: 'sample-students-xlsx',
  });

  // 2. Seed sample Faculty Handbook (.txt/policy text) - Public institutional handbook!
  const handbookBuf = Buffer.from(buildSampleFacultyHandbookText(), 'utf8');
  await ingestUploadedBuffer({
    buffer: handbookBuf,
    originalName: 'Faculty_Handbook_2026.txt',
    mimeType: 'text/plain',
    ai,
    isSample: true,
    customId: 'sample-faculty-handbook',
  });
}

import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import {
  AgentPipelineRun,
  ExecutionTrace,
  RoutingPolicyConfig,
  RoutingRule,
  SpreadsheetSummary,
  StudioDocument,
} from '../types/router';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'nexusroute.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export interface ChunkRecord {
  id: string;
  documentId: string;
  chunkIndex: number;
  locationLabel: string;
  content: string;
  redactedContent: string;
  hasPii: boolean;
  embedding?: number[];
}

export interface AgentLogInput {
  id?: string;
  runId: string;
  documentId: string;
  datasetName: string;
  stage: 'analyst' | 'mentor' | 'scheduler' | 'rag' | 'excel' | string;
  title: string;
  modelId: string;
  complexityScore: number;
  privacyPosture: string;
  maskedTokenCount?: number;
  latencyMs: number;
  cost: number;
  baselineCost: number;
  traceId?: string;
  isOverridden?: boolean;
  promptPreview?: string;
  outputPreview: string;
  metadata?: Record<string, unknown>;
  createdAt?: string;
}

export interface AgentLogRecord {
  id: string;
  runId: string;
  documentId: string;
  datasetName: string;
  stage: string;
  title: string;
  modelId: string;
  complexityScore: number;
  privacyPosture: string;
  maskedTokenCount: number;
  latencyMs: number;
  cost: number;
  baselineCost: number;
  traceId?: string;
  isOverridden: boolean;
  promptPreview: string;
  outputPreview: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface PersistentHistoryQuery {
  type?: 'all' | 'documents' | 'agents' | 'logs' | 'traces';
  documentId?: string;
  search?: string;
  privacyMode?: string;
  limit?: number;
}

export interface PersistentHistoryResult {
  documents: StudioDocument[];
  agentRuns: AgentPipelineRun[];
  agentLogs: AgentLogRecord[];
  traces: ExecutionTrace[];
  summary: {
    totalDocuments: number;
    totalAgentRuns: number;
    totalAgentLogs: number;
    totalTraces: number;
    totalAgentCost: number;
    totalCostSaved: number;
  };
}

export function getDbInstance(): Database.Database {
  return db;
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS policy_settings (
      id TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS routing_rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL DEFAULT 1,
      condition_type TEXT NOT NULL,
      condition_value TEXT NOT NULL,
      target_model_id TEXT NOT NULL,
      reason_template TEXT NOT NULL,
      hit_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS execution_traces (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      request_source TEXT,
      prompt TEXT NOT NULL,
      selected_model_id TEXT NOT NULL,
      is_overridden INTEGER NOT NULL DEFAULT 0,
      total_cost REAL NOT NULL DEFAULT 0,
      baseline_cost REAL NOT NULL DEFAULT 0,
      overall_complexity INTEGER NOT NULL DEFAULT 0,
      matched_rule_id TEXT,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      file_type TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sensitivity TEXT NOT NULL,
      pii_summary_json TEXT NOT NULL,
      local_lock INTEGER NOT NULL DEFAULT 0,
      is_sample INTEGER NOT NULL DEFAULT 0,
      page_or_row_count INTEGER NOT NULL DEFAULT 0,
      chunk_count INTEGER NOT NULL DEFAULT 0,
      has_embeddings INTEGER NOT NULL DEFAULT 0,
      raw_preview TEXT NOT NULL,
      sheet_summary_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      location_label TEXT NOT NULL,
      content TEXT NOT NULL,
      redacted_content TEXT NOT NULL,
      has_pii INTEGER NOT NULL DEFAULT 0,
      embedding_json TEXT,
      FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS pii_token_vault (
      token TEXT PRIMARY KEY,
      original_value TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      document_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      dataset_name TEXT NOT NULL,
      cohort_focus TEXT NOT NULL,
      privacy_mode TEXT NOT NULL,
      status TEXT NOT NULL,
      total_cost REAL NOT NULL DEFAULT 0,
      baseline_cost REAL NOT NULL DEFAULT 0,
      total_latency_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_logs (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      document_id TEXT NOT NULL,
      dataset_name TEXT NOT NULL,
      stage TEXT NOT NULL,
      title TEXT NOT NULL,
      model_id TEXT NOT NULL,
      complexity_score INTEGER NOT NULL DEFAULT 0,
      privacy_posture TEXT NOT NULL,
      masked_token_count INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      cost REAL NOT NULL DEFAULT 0,
      baseline_cost REAL NOT NULL DEFAULT 0,
      trace_id TEXT,
      is_overridden INTEGER NOT NULL DEFAULT 0,
      prompt_preview TEXT NOT NULL DEFAULT '',
      output_preview TEXT NOT NULL DEFAULT '',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_agent_logs_run_id ON agent_logs(run_id);
    CREATE INDEX IF NOT EXISTS idx_agent_logs_document_id ON agent_logs(document_id);
    CREATE INDEX IF NOT EXISTS idx_agent_logs_created_at ON agent_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_document_chunks_doc_id ON document_chunks(document_id);
  `);
}

initDatabase();

// --- Policy & Routing Rules ---

export function loadPolicyFromDb(defaultPolicy: RoutingPolicyConfig): RoutingPolicyConfig {
  const row = db.prepare('SELECT payload_json FROM policy_settings WHERE id = ?').get('default') as
    | { payload_json: string }
    | undefined;

  const rulesRows = db
    .prepare('SELECT * FROM routing_rules ORDER BY priority ASC, created_at ASC')
    .all() as any[];

  let settings: Omit<RoutingPolicyConfig, 'customRules'>;
  if (row) {
    const parsed = JSON.parse(row.payload_json);
    const { customRules: _ignored, ...rest } = parsed;
    settings = { ...defaultPolicy, ...rest };
  } else {
    const { customRules: _ignored, ...rest } = defaultPolicy;
    settings = rest;
    savePolicySettingsToDb(defaultPolicy);
  }

  let customRules: RoutingRule[];
  if (rulesRows.length > 0) {
    customRules = rulesRows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description || '',
      enabled: Boolean(r.enabled),
      priority: r.priority,
      conditionType: r.condition_type,
      conditionValue: r.condition_value,
      targetModelId: r.target_model_id,
      reasonTemplate: r.reason_template,
      hitCount: r.hit_count || 0,
      createdAt: r.created_at,
    }));
  } else {
    customRules = defaultPolicy.customRules.map((r) => ({ ...r }));
    replaceRulesInDb(customRules);
  }

  return {
    ...settings,
    customRules,
  };
}

export function savePolicySettingsToDb(policy: RoutingPolicyConfig) {
  const { customRules: _omit, ...settingsOnly } = policy;
  db.prepare(
    `INSERT INTO policy_settings (id, payload_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`
  ).run('default', JSON.stringify(settingsOnly), new Date().toISOString());
}

export function replaceRulesInDb(rules: RoutingRule[]) {
  const tx = db.transaction((items: RoutingRule[]) => {
    db.prepare('DELETE FROM routing_rules').run();
    const insert = db.prepare(`
      INSERT INTO routing_rules (
        id, name, description, enabled, priority, condition_type,
        condition_value, target_model_id, reason_template, hit_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    items.forEach((r, idx) => {
      insert.run(
        r.id,
        r.name,
        r.description || '',
        r.enabled ? 1 : 0,
        typeof r.priority === 'number' ? r.priority : idx + 1,
        r.conditionType,
        r.conditionValue,
        r.targetModelId,
        r.reasonTemplate,
        r.hitCount || 0,
        r.createdAt || new Date().toISOString()
      );
    });
  });
  tx(rules);
}

export function incrementRuleHitInDb(ruleId: string) {
  db.prepare('UPDATE routing_rules SET hit_count = hit_count + 1 WHERE id = ?').run(ruleId);
}

// --- Execution Traces ---

export function getTracesCount(): number {
  const row = db.prepare('SELECT COUNT(*) as cnt FROM execution_traces').get() as { cnt: number };
  return row.cnt;
}

export function getAllTracesFromDb(limit = 250): ExecutionTrace[] {
  const rows = db
    .prepare('SELECT payload_json FROM execution_traces ORDER BY timestamp DESC LIMIT ?')
    .all(limit) as { payload_json: string }[];
  return rows.map((r) => JSON.parse(r.payload_json) as ExecutionTrace);
}

export function getTraceByIdFromDb(id: string): ExecutionTrace | null {
  const row = db.prepare('SELECT payload_json FROM execution_traces WHERE id = ?').get(id) as
    | { payload_json: string }
    | undefined;
  return row ? (JSON.parse(row.payload_json) as ExecutionTrace) : null;
}

export function upsertTraceInDb(trace: ExecutionTrace) {
  db.prepare(`
    INSERT INTO execution_traces (
      id, timestamp, request_source, prompt, selected_model_id, is_overridden,
      total_cost, baseline_cost, overall_complexity, matched_rule_id, payload_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      selected_model_id = excluded.selected_model_id,
      is_overridden = excluded.is_overridden,
      total_cost = excluded.total_cost,
      baseline_cost = excluded.baseline_cost,
      overall_complexity = excluded.overall_complexity,
      matched_rule_id = excluded.matched_rule_id,
      payload_json = excluded.payload_json
  `).run(
    trace.id,
    trace.timestamp,
    trace.requestSource || 'Router Gateway',
    trace.prompt,
    trace.selectedModelId,
    trace.isOverridden ? 1 : 0,
    trace.totalCost,
    trace.baselineCost,
    trace.routingAnalysis.overallComplexity,
    trace.matchedRuleId || null,
    JSON.stringify(trace)
  );
}

// --- PII Token Vault ---

export function getVaultTokenByOriginal(originalValue: string): string | null {
  const row = db
    .prepare('SELECT token FROM pii_token_vault WHERE original_value = ? LIMIT 1')
    .get(originalValue) as { token: string } | undefined;
  return row?.token || null;
}

export function saveVaultToken(token: string, originalValue: string, entityType: string, documentId?: string) {
  db.prepare(`
    INSERT OR IGNORE INTO pii_token_vault (token, original_value, entity_type, document_id, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(token, originalValue, entityType, documentId || null, new Date().toISOString());
}

// --- Documents & Chunks ---

function mapDocumentRow(row: any): StudioDocument {
  return {
    id: row.id,
    name: row.name,
    fileType: row.file_type,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    sensitivity: row.sensitivity,
    piiSummary: JSON.parse(row.pii_summary_json),
    localLock: Boolean(row.local_lock),
    isSample: Boolean(row.is_sample),
    pageOrRowCount: row.page_or_row_count,
    chunkCount: row.chunk_count,
    hasEmbeddings: Boolean(row.has_embeddings),
    rawPreview: row.raw_preview,
    sheetSummary: row.sheet_summary_json ? (JSON.parse(row.sheet_summary_json) as SpreadsheetSummary) : undefined,
    createdAt: row.created_at,
  };
}

export function getDocumentsCount(): number {
  const row = db.prepare('SELECT COUNT(*) as cnt FROM documents').get() as { cnt: number };
  return row.cnt;
}

export function listDocumentsFromDb(): StudioDocument[] {
  const rows = db.prepare('SELECT * FROM documents ORDER BY created_at DESC').all();
  return rows.map(mapDocumentRow);
}

export function getDocumentByIdFromDb(id: string): StudioDocument | null {
  const row = db.prepare('SELECT * FROM documents WHERE id = ?').get(id);
  return row ? mapDocumentRow(row) : null;
}

/**
 * Persists an uploaded or parsed document along with its indexed chunks atomically in local SQLite.
 */
export function storeUploadedDocument(doc: StudioDocument, chunks: ChunkRecord[]): StudioDocument {
  const storedDoc: StudioDocument = {
    ...doc,
    chunkCount: chunks.length,
  };

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO documents (
        id, name, file_type, mime_type, size_bytes, sensitivity, pii_summary_json,
        local_lock, is_sample, page_or_row_count, chunk_count, has_embeddings,
        raw_preview, sheet_summary_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        sensitivity = excluded.sensitivity,
        pii_summary_json = excluded.pii_summary_json,
        local_lock = excluded.local_lock,
        chunk_count = excluded.chunk_count,
        has_embeddings = excluded.has_embeddings,
        raw_preview = excluded.raw_preview,
        sheet_summary_json = excluded.sheet_summary_json
    `).run(
      storedDoc.id,
      storedDoc.name,
      storedDoc.fileType,
      storedDoc.mimeType,
      storedDoc.sizeBytes,
      storedDoc.sensitivity,
      JSON.stringify(storedDoc.piiSummary),
      storedDoc.localLock ? 1 : 0,
      storedDoc.isSample ? 1 : 0,
      storedDoc.pageOrRowCount,
      chunks.length,
      storedDoc.hasEmbeddings ? 1 : 0,
      storedDoc.rawPreview,
      storedDoc.sheetSummary ? JSON.stringify(storedDoc.sheetSummary) : null,
      storedDoc.createdAt
    );

    db.prepare('DELETE FROM document_chunks WHERE document_id = ?').run(storedDoc.id);
    const insertChunk = db.prepare(`
      INSERT INTO document_chunks (
        id, document_id, chunk_index, location_label, content,
        redacted_content, has_pii, embedding_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const c of chunks) {
      insertChunk.run(
        c.id,
        c.documentId,
        c.chunkIndex,
        c.locationLabel,
        c.content,
        c.redactedContent,
        c.hasPii ? 1 : 0,
        c.embedding ? JSON.stringify(c.embedding) : null
      );
    }
  });
  tx();

  return storedDoc;
}

export function saveDocumentWithChunks(doc: StudioDocument, chunks: ChunkRecord[]) {
  storeUploadedDocument(doc, chunks);
}

export function deleteDocumentFromDb(id: string): boolean {
  const info = db.prepare('DELETE FROM documents WHERE id = ?').run(id);
  db.prepare('DELETE FROM pii_token_vault WHERE document_id = ?').run(id);
  return info.changes > 0;
}

export function getChunksByDocumentId(documentId: string): ChunkRecord[] {
  const rows = db
    .prepare('SELECT * FROM document_chunks WHERE document_id = ? ORDER BY chunk_index ASC')
    .all(documentId) as any[];
  return rows.map((r) => ({
    id: r.id,
    documentId: r.document_id,
    chunkIndex: r.chunk_index,
    locationLabel: r.location_label,
    content: r.content,
    redactedContent: r.redacted_content,
    hasPii: Boolean(r.has_pii),
    embedding: r.embedding_json ? (JSON.parse(r.embedding_json) as number[]) : undefined,
  }));
}

// --- Agent Pipeline Runs & Granular Agent Logs ---

function mapAgentLogRow(r: any): AgentLogRecord {
  return {
    id: r.id,
    runId: r.run_id,
    documentId: r.document_id,
    datasetName: r.dataset_name,
    stage: r.stage,
    title: r.title,
    modelId: r.model_id,
    complexityScore: r.complexity_score,
    privacyPosture: r.privacy_posture,
    maskedTokenCount: r.masked_token_count || 0,
    latencyMs: r.latency_ms || 0,
    cost: r.cost || 0,
    baselineCost: r.baseline_cost || 0,
    traceId: r.trace_id || undefined,
    isOverridden: Boolean(r.is_overridden),
    promptPreview: r.prompt_preview || '',
    outputPreview: r.output_preview || '',
    metadata: r.metadata_json ? JSON.parse(r.metadata_json) : {},
    createdAt: r.created_at,
  };
}

/**
 * Persists an agent stage execution or interaction log entry in local SQLite (`agent_logs`).
 */
export function saveAgentLog(entry: AgentLogInput): AgentLogRecord {
  const id = entry.id || `alog-${entry.runId}-${entry.stage}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
  const createdAt = entry.createdAt || new Date().toISOString();
  const promptPreview = (entry.promptPreview || '').slice(0, 600);
  const outputPreview = (entry.outputPreview || '').slice(0, 1200);
  const metadataJson = JSON.stringify(entry.metadata || {});

  db.prepare(`
    INSERT INTO agent_logs (
      id, run_id, document_id, dataset_name, stage, title, model_id,
      complexity_score, privacy_posture, masked_token_count, latency_ms,
      cost, baseline_cost, trace_id, is_overridden, prompt_preview,
      output_preview, metadata_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      model_id = excluded.model_id,
      privacy_posture = excluded.privacy_posture,
      latency_ms = excluded.latency_ms,
      cost = excluded.cost,
      baseline_cost = excluded.baseline_cost,
      is_overridden = excluded.is_overridden,
      output_preview = excluded.output_preview,
      metadata_json = excluded.metadata_json
  `).run(
    id,
    entry.runId,
    entry.documentId,
    entry.datasetName,
    entry.stage,
    entry.title,
    entry.modelId,
    entry.complexityScore,
    entry.privacyPosture,
    entry.maskedTokenCount || 0,
    entry.latencyMs,
    entry.cost,
    entry.baselineCost,
    entry.traceId || null,
    entry.isOverridden ? 1 : 0,
    promptPreview,
    outputPreview,
    metadataJson,
    createdAt
  );

  return {
    id,
    runId: entry.runId,
    documentId: entry.documentId,
    datasetName: entry.datasetName,
    stage: entry.stage,
    title: entry.title,
    modelId: entry.modelId,
    complexityScore: entry.complexityScore,
    privacyPosture: entry.privacyPosture,
    maskedTokenCount: entry.maskedTokenCount || 0,
    latencyMs: entry.latencyMs,
    cost: entry.cost,
    baselineCost: entry.baselineCost,
    traceId: entry.traceId,
    isOverridden: Boolean(entry.isOverridden),
    promptPreview,
    outputPreview,
    metadata: entry.metadata || {},
    createdAt,
  };
}

export function saveAgentRunInDb(run: AgentPipelineRun) {
  db.prepare(`
    INSERT INTO agent_runs (
      id, document_id, dataset_name, cohort_focus, privacy_mode,
      status, total_cost, baseline_cost, total_latency_ms, created_at, payload_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      status = excluded.status,
      total_cost = excluded.total_cost,
      baseline_cost = excluded.baseline_cost,
      total_latency_ms = excluded.total_latency_ms,
      payload_json = excluded.payload_json
  `).run(
    run.id,
    run.documentId,
    run.datasetName,
    run.cohortFocus,
    run.privacyMode,
    run.status,
    run.totalCost,
    run.baselineCost,
    run.totalLatencyMs,
    run.createdAt,
    JSON.stringify(run)
  );
}

export function listAgentRunsFromDb(limit = 30): AgentPipelineRun[] {
  const rows = db
    .prepare('SELECT payload_json FROM agent_runs ORDER BY created_at DESC LIMIT ?')
    .all(limit) as { payload_json: string }[];
  return rows.map((r) => JSON.parse(r.payload_json) as AgentPipelineRun);
}

export function getAgentRunByIdFromDb(id: string): AgentPipelineRun | null {
  const row = db.prepare('SELECT payload_json FROM agent_runs WHERE id = ?').get(id) as
    | { payload_json: string }
    | undefined;
  return row ? (JSON.parse(row.payload_json) as AgentPipelineRun) : null;
}

/**
 * Queries persisted local SQLite history across uploaded documents, multi-agent runs,
 * granular stage logs, and execution traces with optional filtering.
 */
export function queryPersistentHistory(query: PersistentHistoryQuery = {}): PersistentHistoryResult {
  const type = query.type || 'all';
  const limit = Math.max(1, Math.min(250, Number(query.limit) || 50));
  const search = (query.search || '').trim();
  const likeTerm = search ? `%${search}%` : '';

  let documents: StudioDocument[] = [];
  if (type === 'all' || type === 'documents') {
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.documentId) {
      clauses.push('id = ?');
      params.push(query.documentId);
    }
    if (likeTerm) {
      clauses.push('(name LIKE ? OR raw_preview LIKE ? OR sensitivity LIKE ?)');
      params.push(likeTerm, likeTerm, likeTerm);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT * FROM documents ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, limit);
    documents = rows.map(mapDocumentRow);
  }

  let agentRuns: AgentPipelineRun[] = [];
  if (type === 'all' || type === 'agents') {
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.documentId) {
      clauses.push('document_id = ?');
      params.push(query.documentId);
    }
    if (query.privacyMode) {
      clauses.push('privacy_mode = ?');
      params.push(query.privacyMode);
    }
    if (likeTerm) {
      clauses.push('(dataset_name LIKE ? OR cohort_focus LIKE ?)');
      params.push(likeTerm, likeTerm);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT payload_json FROM agent_runs ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, limit) as { payload_json: string }[];
    agentRuns = rows.map((r) => JSON.parse(r.payload_json) as AgentPipelineRun);
  }

  let agentLogs: AgentLogRecord[] = [];
  if (type === 'all' || type === 'logs' || type === 'agents') {
    const clauses: string[] = [];
    const params: any[] = [];
    if (query.documentId) {
      clauses.push('document_id = ?');
      params.push(query.documentId);
    }
    if (likeTerm) {
      clauses.push('(dataset_name LIKE ? OR title LIKE ? OR model_id LIKE ? OR output_preview LIKE ?)');
      params.push(likeTerm, likeTerm, likeTerm, likeTerm);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT * FROM agent_logs ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, limit);
    agentLogs = rows.map(mapAgentLogRow);
  }

  let traces: ExecutionTrace[] = [];
  if (type === 'all' || type === 'traces') {
    const clauses: string[] = [];
    const params: any[] = [];
    if (likeTerm) {
      clauses.push('(prompt LIKE ? OR request_source LIKE ? OR selected_model_id LIKE ?)');
      params.push(likeTerm, likeTerm, likeTerm);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT payload_json FROM execution_traces ${where} ORDER BY timestamp DESC LIMIT ?`)
      .all(...params, limit) as { payload_json: string }[];
    traces = rows.map((r) => JSON.parse(r.payload_json) as ExecutionTrace);
  }

  const counts = {
    totalDocuments: (db.prepare('SELECT COUNT(*) as cnt FROM documents').get() as { cnt: number }).cnt,
    totalAgentRuns: (db.prepare('SELECT COUNT(*) as cnt FROM agent_runs').get() as { cnt: number }).cnt,
    totalAgentLogs: (db.prepare('SELECT COUNT(*) as cnt FROM agent_logs').get() as { cnt: number }).cnt,
    totalTraces: (db.prepare('SELECT COUNT(*) as cnt FROM execution_traces').get() as { cnt: number }).cnt,
  };

  const agentTotals = db
    .prepare('SELECT COALESCE(SUM(total_cost), 0) as cost, COALESCE(SUM(baseline_cost), 0) as baseline FROM agent_runs')
    .get() as { cost: number; baseline: number };

  return {
    documents,
    agentRuns,
    agentLogs,
    traces,
    summary: {
      ...counts,
      totalAgentCost: Number((agentTotals.cost || 0).toFixed(6)),
      totalCostSaved: Number(Math.max(0, (agentTotals.baseline || 0) - (agentTotals.cost || 0)).toFixed(6)),
    },
  };
}

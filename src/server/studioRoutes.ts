import type { Express } from 'express';
import multer from 'multer';
import { GoogleGenAI } from '@google/genai';
import { analyzeComplexity } from '../lib/classifier';
import {
  calculateCost,
  DEFAULT_CLOUD_LITE_MODEL_ID,
  DEFAULT_CLOUD_STANDARD_MODEL_ID,
  DEFAULT_LOCAL_MODEL_ID,
  FLAGSHIP_MODEL_ID,
  SUPPORTED_MODELS,
} from '../lib/pricing';
import {
  ExecutionTrace,
  RoutingPolicyConfig,
  StudioPrivacyMode,
} from '../types/router';
import {
  deleteDocumentFromDb,
  getChunksByDocumentId,
  storeUploadedDocument,
  upsertTraceInDb,
} from '../lib/db';
import {
  computeSpreadsheetSummary,
  ingestUploadedBuffer,
  retrieveRelevantChunks,
} from './documentEngine';
import { anonymizeTextWithVault, rehydrateText } from './privacy';
import {
  ModelExecutorCallbacks,
  overrideAgentStage,
  runThreeStageAgentPipeline,
} from './agentPipeline';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  deleteUserDocumentPg,
  getOrCreateUser,
  getUserDocumentByIdPg,
  getUserPolicyFromPg,
  incrementUserRuleHitInPg,
  listUserAgentRunsPg,
  queryUserPersistentHistoryPg,
  upsertUserDocumentPg,
  upsertUserTracePg,
} from '../db/repository.ts';
import { ensureUserSampleDocuments } from './workspaceSync.ts';

const ALLOWED_EXTENSIONS = /\.(xlsx|xls|csv|pdf|docx|txt|md)$/i;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 12 * 1024 * 1024, // 12 MB
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_EXTENSIONS.test(file.originalname)) {
      cb(
        new Error(
          'Unsupported file type. Allowed formats: .xlsx, .xls, .csv, .pdf, .docx, .txt, .md'
        )
      );
      return;
    }
    cb(null, true);
  },
});

async function resolveAuthUser(req: AuthRequest) {
  return getOrCreateUser(req.user!.uid, req.user!.email, req.user!.name);
}

export function registerStudioRoutes(
  app: Express,
  deps: {
    ai: GoogleGenAI | null;
    getPolicyForUser?: (userId: number) => Promise<RoutingPolicyConfig>;
    executors: ModelExecutorCallbacks;
  }
) {
  const getPolicy = deps.getPolicyForUser || ((userId: number) => getUserPolicyFromPg(userId));

  // List authenticated user's documents & spreadsheets from Cloud SQL PostgreSQL
  app.get('/api/studio/documents', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthUser(req);
      const documents = await ensureUserSampleDocuments(dbUser.id, deps.ai);
      res.json({ documents });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to list documents.' });
    }
  });

  // Upload & parse .xlsx, .csv, .pdf, .docx, .txt natively on server & persist to Cloud SQL PostgreSQL
  app.post('/api/studio/documents/upload', requireAuth, (req: AuthRequest, res) => {
    upload.single('file')(req, res, async (uploadErr: any) => {
      if (uploadErr) {
        return res.status(400).json({ error: uploadErr.message || 'Invalid file upload.' });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'Please select a file to upload.' });
      }
      try {
        const dbUser = await resolveAuthUser(req);
        const anonymizeOnStore = req.body?.anonymizeOnStore === 'true';
        const customId = `doc-u${dbUser.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const doc = await ingestUploadedBuffer({
          buffer: req.file.buffer,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype || 'application/octet-stream',
          ai: deps.ai,
          customId,
          anonymizeOnStore,
        });
        await upsertUserDocumentPg(dbUser.id, doc);
        res.json({
          document: doc,
          processingReport: {
            parser:
              doc.fileType === 'pdf'
                ? 'pdf-parse'
                : doc.fileType === 'xlsx' || doc.fileType === 'csv'
                ? 'xlsx'
                : doc.fileType,
            piiEntitiesDetected: doc.piiSummary.totalEntities,
            sensitivity: doc.sensitivity,
            chunksStored: doc.chunkCount,
            rowsOrPages: doc.pageOrRowCount,
            anonymizedOnStore: anonymizeOnStore,
            persisted: true,
          },
        });
      } catch (err: any) {
        res.status(400).json({ error: err.message || 'Failed to parse uploaded document.' });
      }
    });
  });

  // Load / reset bundled sample datasets for authenticated user
  app.post('/api/studio/documents/load-samples', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthUser(req);
      const documents = await ensureUserSampleDocuments(dbUser.id, deps.ai, true);
      res.json({ documents });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to load sample datasets.' });
    }
  });

  // Inspect indexed chunks & PII redaction preview for user-owned document
  app.get('/api/studio/documents/:id/chunks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthUser(req);
      const doc = await getUserDocumentByIdPg(dbUser.id, req.params.id);
      if (!doc) {
        return res.status(404).json({ error: 'Document not found.' });
      }
      const chunks = getChunksByDocumentId(req.params.id).map((c) => ({
        id: c.id,
        chunkIndex: c.chunkIndex,
        locationLabel: c.locationLabel,
        content: c.content,
        redactedContent: c.redactedContent,
        hasPii: c.hasPii,
        hasEmbedding: Boolean(c.embedding && c.embedding.length > 0),
      }));
      res.json({ chunks });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to load indexed chunks.' });
    }
  });

  // Delete user-owned document
  app.delete('/api/studio/documents/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthUser(req);
      const deleted = await deleteUserDocumentPg(dbUser.id, req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: 'Document not found.' });
      }
      deleteDocumentFromDb(req.params.id);
      const documents = await ensureUserSampleDocuments(dbUser.id, deps.ai, false).catch(() => []);
      res.json({ success: true, documents });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to delete document.' });
    }
  });

  // Recompute deterministic ($0 LLM cost) spreadsheet metrics for custom pass threshold
  app.post('/api/studio/excel/recompute', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthUser(req);
      const { documentId, passThreshold } = req.body as {
        documentId?: string;
        passThreshold?: number;
      };
      if (!documentId) {
        return res.status(400).json({ error: 'documentId is required.' });
      }
      const doc = await getUserDocumentByIdPg(dbUser.id, documentId);
      if (!doc || !doc.sheetSummary) {
        return res.status(404).json({ error: 'Spreadsheet document not found.' });
      }
      const threshold = Math.max(10, Math.min(95, Number(passThreshold) || 50));
      const updatedSummary = computeSpreadsheetSummary(
        doc.sheetSummary.sheetName,
        doc.sheetSummary.sheetNames,
        doc.sheetSummary.headers,
        doc.sheetSummary.rawRows,
        threshold
      );
      const updatedDoc = { ...doc, sheetSummary: updatedSummary };
      const existingChunks = getChunksByDocumentId(doc.id);
      storeUploadedDocument(updatedDoc, existingChunks);
      await upsertUserDocumentPg(dbUser.id, updatedDoc);
      res.json({ document: updatedDoc });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to recompute spreadsheet statistics.' });
    }
  });

  // Natural-language Q&A over a parsed spreadsheet ($0 pre-compute + privacy-gated LLM synthesis)
  app.post('/api/studio/excel/query', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthUser(req);
      const { documentId, question, privacyMode = 'auto' } = req.body as {
        documentId?: string;
        question?: string;
        privacyMode?: StudioPrivacyMode;
      };

      if (!documentId || !question?.trim()) {
        return res.status(400).json({ error: 'documentId and question are required.' });
      }

      const doc = await getUserDocumentByIdPg(dbUser.id, documentId);
      if (!doc || !doc.sheetSummary) {
        return res.status(404).json({ error: 'Spreadsheet dataset not found.' });
      }

      const policy = await getPolicy(dbUser.id);
      const s = doc.sheetSummary;
      const deterministicFactsUsed = [
        `Rows Analyzed: ${s.rowCount} (${s.sheetName})`,
        `Pass Threshold: ${s.passThreshold}% · Overall Pass Rate: ${s.overallPassRatePercent}%`,
        `Mean Score Across Subjects: ${s.overallMeanScore}% · At-Risk Count: ${s.atRiskCount}`,
        ...s.columnStats.map(
          (c) =>
            `${c.column}: Mean ${c.mean}%, Median ${c.median}%, Range ${c.min}–${c.max}% (${c.passRatePercent}% pass)`
        ),
      ];

      const isConfidential = doc.sensitivity === 'confidential_pii' || doc.localLock;
      const forceLocal =
        privacyMode === 'strict_local' ||
        policy.privacyStrictLocal ||
        (isConfidential && privacyMode === 'auto');

      const rowsForPrompt = forceLocal ? s.rawRows.slice(0, 15) : s.anonymizedRows.slice(0, 15);
      const rawPrompt = [
        `[SPREADSHEET ANALYTICS CONTEXT]`,
        `File: ${doc.name}`,
        `Deterministic Summary Facts:\n${deterministicFactsUsed.map((f) => `- ${f}`).join('\n')}`,
        `Sample Rows (${forceLocal ? 'Authorized Local View' : 'PII-Masked View'}):\n${JSON.stringify(rowsForPrompt)}`,
        `User Question: ${question.trim()}`,
      ].join('\n\n');

      const knownNames = s.rawRows
        .map((r) => {
          const k = Object.keys(r).find((col) =>
            /^(?:name|student(?:_?name)?|full_?name)$/i.test(col)
          );
          return k ? String(r[k] || '') : '';
        })
        .filter(Boolean);

      let promptForModel = rawPrompt;
      let tokenMap: Record<string, string> = {};
      let maskedTokenCount = 0;

      if (!forceLocal && (isConfidential || privacyMode === 'anonymize_cloud')) {
        const redacted = anonymizeTextWithVault(rawPrompt, doc.id, knownNames);
        promptForModel = redacted.redactedText;
        tokenMap = redacted.tokenMap;
        maskedTokenCount = redacted.maskedCount;
      }

      const analysis = analyzeComplexity(question.trim(), policy);
      if (analysis.matchedRuleId) {
        await incrementUserRuleHitInPg(dbUser.id, analysis.matchedRuleId);
      }

      const chosenModelId = forceLocal
        ? 'local-qwen-2.5-7b'
        : analysis.overallComplexity > policy.cloudLiteThreshold
        ? DEFAULT_CLOUD_STANDARD_MODEL_ID
        : DEFAULT_CLOUD_LITE_MODEL_ID;
      const spec = SUPPORTED_MODELS.find((m) => m.id === chosenModelId) || SUPPORTED_MODELS[0];

      const execRes = spec.isLocal
        ? await deps.executors.executeLocal(promptForModel, spec.id)
        : await deps.executors.executeCloud(
            promptForModel,
            spec.id,
            'You are an academic spreadsheet analyst. Answer accurately using the pre-computed statistics and rows provided. Cite exact percentages and subject names.'
          );

      const answer =
        Object.keys(tokenMap).length > 0 ? rehydrateText(execRes.text, tokenMap) : execRes.text;
      const cost = calculateCost(spec.id, execRes.tokens.input, execRes.tokens.output);
      const baselineCost = calculateCost(
        FLAGSHIP_MODEL_ID,
        execRes.tokens.input,
        execRes.tokens.output
      );
      const reductionPct =
        baselineCost > 0
          ? Math.max(0, Number((((baselineCost - cost) / baselineCost) * 100).toFixed(1)))
          : 0;

      const privacyModeUsed: 'strict_local' | 'anonymized_cloud' | 'public_cloud' = spec.isLocal
        ? 'strict_local'
        : isConfidential || maskedTokenCount > 0
        ? 'anonymized_cloud'
        : 'public_cloud';

      const trace: ExecutionTrace = {
        id: `trace-xlsx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp: new Date().toISOString(),
        requestSource: 'Studio · Excel Analytics',
        prompt: `[${doc.name}] ${question.trim()}`,
        routingAnalysis: {
          ...analysis,
          recommendedModelId: spec.id,
          recommendedModelTier: spec.tier,
          routingPolicyMatched:
            privacyModeUsed === 'strict_local'
              ? 'Zero-Egress Student Data Lock'
              : privacyModeUsed === 'anonymized_cloud'
              ? 'PII-Masked Cloud Dispatch'
              : analysis.routingPolicyMatched,
          routingRationale:
            privacyModeUsed === 'strict_local'
              ? `Spreadsheet contains student marks/PII; confined to ${spec.name} ($0 egress). Pre-computed math saved ~85% tokens.`
              : `Pre-computed statistics summarized first; anonymized question routed to ${spec.name} (${maskedTokenCount} identifiers masked).`,
        },
        selectedModelId: spec.id,
        isOverridden: false,
        matchedRuleId: analysis.matchedRuleId,
        matchedRuleName: analysis.matchedRuleName,
        finalOutput: answer,
        totalLatencyMs: execRes.latencyMs,
        totalTokens: {
          input: execRes.tokens.input,
          output: execRes.tokens.output,
          total: execRes.tokens.input + execRes.tokens.output,
        },
        totalCost: cost,
        baselineCost,
        costReductionPercent: reductionPct,
      };

      upsertTraceInDb(trace);
      await upsertUserTracePg(dbUser.id, trace);

      res.json({
        documentId: doc.id,
        documentName: doc.name,
        question: question.trim(),
        answer,
        privacyModeUsed,
        maskedTokenCount,
        deterministicFactsUsed,
        trace,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Spreadsheet query failed.' });
    }
  });

  // Privacy-Aware Document RAG Query
  app.post('/api/studio/rag/query', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthUser(req);
      const { documentId, question, privacyMode = 'auto', topK = 4 } = req.body as {
        documentId?: string;
        question?: string;
        privacyMode?: StudioPrivacyMode;
        topK?: number;
      };

      if (!documentId || !question?.trim()) {
        return res.status(400).json({ error: 'documentId and question are required.' });
      }

      const doc = await getUserDocumentByIdPg(dbUser.id, documentId);
      if (!doc) {
        return res.status(404).json({ error: 'Document not found in your vault.' });
      }

      const policy = await getPolicy(dbUser.id);
      const isConfidential = doc.sensitivity === 'confidential_pii' || doc.localLock;
      const forceLocal =
        privacyMode === 'strict_local' ||
        policy.privacyStrictLocal ||
        (isConfidential && privacyMode === 'auto');

      const citations = await retrieveRelevantChunks({
        documentId: doc.id,
        query: question.trim(),
        topK: Math.max(1, Math.min(8, Number(topK) || 4)),
        ai: deps.ai,
        allowCloudEmbedding: !forceLocal && !isConfidential,
      });

      let maskedTokenCount = 0;
      let tokenMap: Record<string, string> = {};

      const passagesText = citations
        .map((c, idx) => {
          const textToUse = forceLocal ? c.content : c.redactedContent;
          return `[Source ${idx + 1} · ${c.locationLabel} · Relevance ${(c.similarityScore * 100).toFixed(0)}%]\n${textToUse}`;
        })
        .join('\n\n');

      let promptForModel = `[RAG CONTEXT]\nDocument: ${doc.name}\n\n${passagesText}\n\nQuestion: ${question.trim()}`;

      if (!forceLocal && (isConfidential || privacyMode === 'anonymize_cloud')) {
        const redacted = anonymizeTextWithVault(promptForModel, doc.id);
        promptForModel = redacted.redactedText;
        tokenMap = redacted.tokenMap;
        maskedTokenCount = redacted.maskedCount;
      }

      const analysis = analyzeComplexity(question.trim(), policy);
      if (analysis.matchedRuleId) {
        await incrementUserRuleHitInPg(dbUser.id, analysis.matchedRuleId);
      }

      const chosenModelId = forceLocal
        ? DEFAULT_LOCAL_MODEL_ID
        : analysis.overallComplexity > policy.cloudLiteThreshold
        ? DEFAULT_CLOUD_STANDARD_MODEL_ID
        : DEFAULT_CLOUD_LITE_MODEL_ID;
      const spec = SUPPORTED_MODELS.find((m) => m.id === chosenModelId) || SUPPORTED_MODELS[0];

      const execRes = spec.isLocal
        ? await deps.executors.executeLocal(promptForModel, spec.id)
        : await deps.executors.executeCloud(
            promptForModel,
            spec.id,
            'You are a grounded institutional document assistant. Answer ONLY from the provided RAG source passages and mention source numbers like [Source 1] where applicable.'
          );

      const answer =
        Object.keys(tokenMap).length > 0 ? rehydrateText(execRes.text, tokenMap) : execRes.text;
      const cost = calculateCost(spec.id, execRes.tokens.input, execRes.tokens.output);
      const baselineCost = calculateCost(
        FLAGSHIP_MODEL_ID,
        execRes.tokens.input,
        execRes.tokens.output
      );
      const reductionPct =
        baselineCost > 0
          ? Math.max(0, Number((((baselineCost - cost) / baselineCost) * 100).toFixed(1)))
          : 0;

      const privacyModeUsed: 'strict_local' | 'anonymized_cloud' | 'public_cloud' = spec.isLocal
        ? 'strict_local'
        : isConfidential || maskedTokenCount > 0
        ? 'anonymized_cloud'
        : 'public_cloud';

      const trace: ExecutionTrace = {
        id: `trace-rag-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp: new Date().toISOString(),
        requestSource: 'Studio · Document RAG',
        prompt: `[RAG: ${doc.name}] ${question.trim()}`,
        routingAnalysis: {
          ...analysis,
          recommendedModelId: spec.id,
          recommendedModelTier: spec.tier,
          routingPolicyMatched:
            privacyModeUsed === 'strict_local'
              ? 'Zero-Egress Document RAG'
              : privacyModeUsed === 'anonymized_cloud'
              ? 'PII-Masked RAG Dispatch'
              : 'Hybrid Document RAG',
          routingRationale: `Retrieved top-${citations.length} passages via ${
            citations[0]?.matchMethod === 'hybrid_embedding_bm25'
              ? 'Hybrid Gemini Vector + BM25'
              : 'Local BM25 Search'
          }; answered via ${spec.name}.`,
        },
        selectedModelId: spec.id,
        isOverridden: false,
        matchedRuleId: analysis.matchedRuleId,
        matchedRuleName: analysis.matchedRuleName,
        finalOutput: answer,
        totalLatencyMs: execRes.latencyMs,
        totalTokens: {
          input: execRes.tokens.input,
          output: execRes.tokens.output,
          total: execRes.tokens.input + execRes.tokens.output,
        },
        totalCost: cost,
        baselineCost,
        costReductionPercent: reductionPct,
      };

      upsertTraceInDb(trace);
      await upsertUserTracePg(dbUser.id, trace);

      res.json({
        documentId: doc.id,
        documentName: doc.name,
        question: question.trim(),
        answer,
        privacyModeUsed,
        maskedTokenCount,
        citations,
        trace,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'RAG query failed.' });
    }
  });

  // List persisted 3-stage Agent Pipeline Runs from Cloud SQL PostgreSQL
  app.get('/api/studio/agents/runs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthUser(req);
      res.json({ runs: await listUserAgentRunsPg(dbUser.id, 25) });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to fetch agent runs.' });
    }
  });

  // Query persistent Cloud SQL history across documents, agent runs, stage logs, and traces
  app.get('/api/studio/history', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthUser(req);
      const { type, documentId, search, privacyMode, limit } = req.query as Record<
        string,
        string | undefined
      >;
      const allowedTypes = ['all', 'documents', 'agents', 'logs', 'traces'];
      const normalizedType = type && allowedTypes.includes(type) ? (type as any) : 'all';
      const history = await queryUserPersistentHistoryPg(dbUser.id, {
        type: normalizedType,
        documentId: documentId || undefined,
        search: search || undefined,
        privacyMode: privacyMode || undefined,
        limit: limit ? Number(limit) : undefined,
      });
      res.json(history);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to query persistent history.' });
    }
  });

  // Execute 3-stage Agent Pipeline (Analyst -> Mentor -> Scheduler)
  app.post('/api/studio/agents/run', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthUser(req);
      const { documentId, cohortFocus, passThreshold, privacyMode = 'auto' } = req.body as {
        documentId?: string;
        cohortFocus?: string;
        passThreshold?: number;
        privacyMode?: StudioPrivacyMode;
      };

      if (!documentId) {
        return res.status(400).json({ error: 'documentId is required.' });
      }

      const policy = await getPolicy(dbUser.id);
      const run = await runThreeStageAgentPipeline({
        userId: dbUser.id,
        documentId,
        cohortFocus:
          (cohortFocus || '').trim() ||
          'Identify at-risk students below 50% and schedule 4-week remedial mentoring.',
        passThreshold,
        privacyMode,
        policy,
        ai: deps.ai,
        executors: deps.executors,
      });

      res.json({ run });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Multi-agent pipeline execution failed.' });
    }
  });

  // Override & re-run a single stage of an Agent Pipeline Run
  app.post('/api/studio/agents/:runId/override-stage', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthUser(req);
      const { runId } = req.params;
      const { stage, targetModelId, reason, adminName } = req.body as {
        stage: 'analyst' | 'mentor' | 'scheduler';
        targetModelId: string;
        reason?: string;
        adminName?: string;
      };

      const updatedRun = await overrideAgentStage({
        userId: dbUser.id,
        runId,
        stage,
        targetModelId,
        reason,
        adminName: adminName || dbUser.displayName || dbUser.email,
        executors: deps.executors,
      });

      res.json({ run: updatedRun });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to override agent stage.' });
    }
  });
}

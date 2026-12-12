import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';
import type {
  AgentPipelineRun,
  ExecutionTrace,
  StudioDocument,
} from '../types/router.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  organization: text('organization').default('NexusRoute Cloud Workspace').notNull(),
  role: text('role').default('AI Systems Architect').notNull(),
  tier: text('tier').default('Enterprise Scale').notNull(),
  monthlyBudgetUsd: integer('monthly_budget_usd').default(25000).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const routingPolicies = pgTable('routing_policies', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  preset: text('preset').default('balanced').notNull(),
  localThreshold: integer('local_threshold').default(35).notNull(),
  cloudLiteThreshold: integer('cloud_lite_threshold').default(72).notNull(),
  privacyStrictLocal: boolean('privacy_strict_local').default(true).notNull(),
  enableAutoDecomposition: boolean('enable_auto_decomposition').default(true).notNull(),
  customOllamaUrl: text('custom_ollama_url'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const routingRules = pgTable('routing_rules', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description').default('').notNull(),
  enabled: boolean('enabled').default(true).notNull(),
  priority: integer('priority').default(1).notNull(),
  conditionType: text('condition_type').notNull(),
  conditionValue: text('condition_value').notNull(),
  targetModelId: text('target_model_id').notNull(),
  reasonTemplate: text('reason_template').notNull(),
  hitCount: integer('hit_count').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const executionTraces = pgTable('execution_traces', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  requestSource: text('request_source').default('Router Gateway').notNull(),
  prompt: text('prompt').notNull(),
  selectedModelId: text('selected_model_id').notNull(),
  isOverridden: boolean('is_overridden').default(false).notNull(),
  totalCost: doublePrecision('total_cost').default(0).notNull(),
  baselineCost: doublePrecision('baseline_cost').default(0).notNull(),
  overallComplexity: integer('overall_complexity').default(0).notNull(),
  matchedRuleId: text('matched_rule_id'),
  payloadJson: jsonb('payload_json').$type<ExecutionTrace>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const studioDocuments = pgTable('studio_documents', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  fileType: text('file_type').notNull(),
  sensitivity: text('sensitivity').notNull(),
  localLock: boolean('local_lock').default(false).notNull(),
  chunkCount: integer('chunk_count').default(0).notNull(),
  pageOrRowCount: integer('page_or_row_count').default(0).notNull(),
  payloadJson: jsonb('payload_json').$type<StudioDocument>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const agentRuns = pgTable('agent_runs', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  documentId: text('document_id').notNull(),
  datasetName: text('dataset_name').notNull(),
  privacyMode: text('privacy_mode').notNull(),
  totalCost: doublePrecision('total_cost').default(0).notNull(),
  baselineCost: doublePrecision('baseline_cost').default(0).notNull(),
  payloadJson: jsonb('payload_json').$type<AgentPipelineRun>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const agentLogs = pgTable('agent_logs', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  runId: text('run_id').notNull(),
  documentId: text('document_id').notNull(),
  datasetName: text('dataset_name').notNull(),
  stage: text('stage').notNull(),
  title: text('title').notNull(),
  modelId: text('model_id').notNull(),
  complexityScore: integer('complexity_score').default(0).notNull(),
  privacyPosture: text('privacy_posture').notNull(),
  maskedTokenCount: integer('masked_token_count').default(0).notNull(),
  latencyMs: integer('latency_ms').default(0).notNull(),
  cost: doublePrecision('cost').default(0).notNull(),
  baselineCost: doublePrecision('baseline_cost').default(0).notNull(),
  traceId: text('trace_id'),
  isOverridden: boolean('is_overridden').default(false).notNull(),
  outputPreview: text('output_preview').default('').notNull(),
  payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ one, many }) => ({
  routingPolicy: one(routingPolicies, {
    fields: [users.id],
    references: [routingPolicies.userId],
  }),
  routingRules: many(routingRules),
  executionTraces: many(executionTraces),
  studioDocuments: many(studioDocuments),
  agentRuns: many(agentRuns),
  agentLogs: many(agentLogs),
}));

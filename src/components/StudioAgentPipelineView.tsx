import React, { useState, useEffect } from 'react';
import {
  Play,
  Download,
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  Loader2,
  CheckCircle2,
  GitBranch,
  Clock,
  ExternalLink,
  Pencil,
  Check,
  Search,
  Database,
} from 'lucide-react';
import { Button as GlisseButton, SegmentedControl as GlisseSegmented } from 'glisse';
import { authFetch } from '../lib/firebase';
import {
  AgentPipelineRun,
  ExecutionTrace,
  ModelSpec,
  StudioDocument,
  StudioPrivacyMode,
} from '../types/router';
import { formatUsd } from '../lib/pricing';

interface StudioAgentPipelineViewProps {
  documents: StudioDocument[];
  selectedDoc: StudioDocument | null;
  models: ModelSpec[];
  privacyMode: StudioPrivacyMode;
  onChangePrivacyMode: (mode: StudioPrivacyMode) => void;
  onInspectTrace: (trace: ExecutionTrace) => void;
  onSystemRefresh: () => void;
}

export const StudioAgentPipelineView: React.FC<StudioAgentPipelineViewProps> = ({
  documents,
  selectedDoc,
  models,
  privacyMode,
  onChangePrivacyMode,
  onInspectTrace,
  onSystemRefresh,
}) => {
  const [pipelineSubView, setPipelineSubView] = useState<'workspace' | 'history'>('workspace');
  const [targetDocId, setTargetDocId] = useState<string>(selectedDoc?.id || documents[0]?.id || '');
  const [cohortFocus, setCohortFocus] = useState(
    'Identify students scoring below 50% in Discrete Math & Data Structures, correlate attendance gaps, and build a 4-week remedial mentoring schedule.'
  );
  const [isRunning, setIsRunning] = useState(false);
  const [runningStep, setRunningStep] = useState<number>(0);
  const [overridingStage, setOverridingStage] = useState<string | null>(null);
  const [loadingTraceStage, setLoadingTraceStage] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<AgentPipelineRun | null>(null);
  const [historyRuns, setHistoryRuns] = useState<AgentPipelineRun[]>([]);
  const [stageOverrideSelection, setStageOverrideSelection] = useState<Record<string, string>>({});
  const [isEditingSchedule, setIsEditingSchedule] = useState(false);
  const [editedScheduleText, setEditedScheduleText] = useState('');
  const [scheduleSavedPulse, setScheduleSavedPulse] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyView, setHistoryView] = useState<'runs' | 'logs'>('runs');
  const [agentLogs, setAgentLogs] = useState<
    Array<{
      id: string;
      runId: string;
      datasetName: string;
      stage: string;
      title: string;
      modelId: string;
      complexityScore: number;
      privacyPosture: string;
      maskedTokenCount: number;
      latencyMs: number;
      cost: number;
      traceId?: string;
      isOverridden: boolean;
      outputPreview: string;
      createdAt: string;
    }>
  >([]);
  const [historySummary, setHistorySummary] = useState<{
    totalAgentRuns: number;
    totalAgentLogs: number;
    totalAgentCost: number;
    totalCostSaved: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (selectedDoc?.id) {
      setTargetDocId(selectedDoc.id);
    } else if (!targetDocId && documents[0]?.id) {
      setTargetDocId(documents[0].id);
    }
  }, [selectedDoc?.id, documents]);

  const fetchAgentRuns = async (searchQuery = historySearch) => {
    try {
      const params = new URLSearchParams({ type: 'agents', limit: '25' });
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      const res = await authFetch(`/api/studio/history?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        const runs: AgentPipelineRun[] = data.agentRuns || [];
        setHistoryRuns(runs);
        setAgentLogs(data.agentLogs || []);
        if (data.summary) setHistorySummary(data.summary);
        if (!activeRun && runs[0]) {
          setActiveRun(runs[0]);
          const sched = runs[0].stages.find((s) => s.stage === 'scheduler');
          if (sched) setEditedScheduleText(sched.output);
        }
      }
    } catch (err) {
      console.error('Failed to load agent runs:', err);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchAgentRuns(historySearch);
    }, 180);
    return () => clearTimeout(timer);
  }, [historySearch]);

  const handleSelectRun = (run: AgentPipelineRun) => {
    setActiveRun(run);
    setIsEditingSchedule(false);
    const sched = run.stages.find((s) => s.stage === 'scheduler');
    setEditedScheduleText(sched?.output || '');
    setPipelineSubView('workspace');
  };

  const handleRunPipeline = async () => {
    if (!targetDocId) return;
    setIsRunning(true);
    setRunningStep(1);
    setIsEditingSchedule(false);
    setErrorMsg(null);
    setPipelineSubView('workspace');

    const stepTimer1 = setTimeout(() => setRunningStep(2), 900);
    const stepTimer2 = setTimeout(() => setRunningStep(3), 1800);

    try {
      const res = await authFetch('/api/studio/agents/run', {
        method: 'POST',
        body: JSON.stringify({
          documentId: targetDocId,
          cohortFocus,
          privacyMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to run multi-agent pipeline');
      handleSelectRun(data.run);
      await fetchAgentRuns();
      onSystemRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      setIsRunning(false);
      setRunningStep(0);
    }
  };

  const handleOverrideStage = async (stage: 'analyst' | 'mentor' | 'scheduler') => {
    if (!activeRun) return;
    const chosenModelId = stageOverrideSelection[stage];
    if (!chosenModelId) return;

    setOverridingStage(stage);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/studio/agents/${activeRun.id}/override-stage`, {
        method: 'POST',
        body: JSON.stringify({
          stage,
          targetModelId: chosenModelId,
          reason: `Studio manual override of ${stage} stage to ${chosenModelId}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Stage override failed');
      handleSelectRun(data.run);
      await fetchAgentRuns();
      onSystemRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setOverridingStage(null);
    }
  };

  const handleInspectStageTrace = async (traceId: string, stageKey: string) => {
    setLoadingTraceStage(stageKey);
    try {
      const res = await authFetch(`/api/traces/${encodeURIComponent(traceId)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.trace) onInspectTrace(data.trace);
      }
    } catch (err) {
      console.error('Failed to fetch stage trace:', err);
    } finally {
      setLoadingTraceStage(null);
    }
  };

  const handleSaveEditedSchedule = () => {
    if (!activeRun) return;
    const updated: AgentPipelineRun = {
      ...activeRun,
      stages: activeRun.stages.map((s) =>
        s.stage === 'scheduler' ? { ...s, output: editedScheduleText } : s
      ),
    };
    setActiveRun(updated);
    setIsEditingSchedule(false);
    setScheduleSavedPulse(true);
    setTimeout(() => setScheduleSavedPulse(false), 1200);
  };

  const handleExportMarkdown = () => {
    if (!activeRun) return;
    const lines = [
      `# NexusRoute 3-Stage Academic Intervention Report`,
      `- Dataset: ${activeRun.datasetName}`,
      `- Focus Goal: ${activeRun.cohortFocus}`,
      `- Total Cost: ${formatUsd(activeRun.totalCost)} (${activeRun.costSavingsPercent}% saved vs flagship baseline)`,
      `- Total Latency: ${activeRun.totalLatencyMs} ms`,
      '',
      ...activeRun.stages.flatMap((s) => [
        `## ${s.title} [${s.modelId} · ${s.privacyPosture}]`,
        s.stage === 'scheduler' && editedScheduleText ? editedScheduleText : s.output,
        '',
      ]),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexusroute-intervention-${activeRun.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const stepperStages = [
    { step: 1, key: 'analyst', label: '01. Cohort Analyst', sub: 'Numeric bottlenecks & at-risk profile' },
    { step: 2, key: 'mentor', label: '02. Academic Mentor', sub: 'Prerequisite bridge & coaching plan' },
    { step: 3, key: 'scheduler', label: '03. Intervention Scheduler', sub: '4-week remedial timetable' },
  ] as const;

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="p-3 rounded-xl bg-[#E84D1C]/10 border border-[#E84D1C]/35 text-[12px] text-[#B91C1C] dark:text-[#FF8A65] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#E84D1C] dark:text-[#FF5C28]" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Sub-view Bar + Privacy Mode */}
      <div className="surface-concrete rounded-2xl border editorial-hairline px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="glisse-shell">
          <GlisseSegmented
            size="sm"
            value={pipelineSubView}
            onValueChange={(val) => setPipelineSubView(val as 'workspace' | 'history')}
            items={[
              { value: 'workspace', label: 'Pipeline Workspace' },
              { value: 'history', label: `Persisted History (${historyRuns.length})` },
            ]}
          />
        </div>

        <div className="flex items-center gap-2 glisse-shell">
          <span className="typo-label">Privacy:</span>
          <GlisseSegmented
            size="sm"
            value={privacyMode}
            onValueChange={(val) => onChangePrivacyMode(val as StudioPrivacyMode)}
            items={[
              { value: 'auto', label: 'Auto' },
              { value: 'strict_local', label: 'Local ($0)' },
              { value: 'anonymize_cloud', label: 'Anonymize' },
            ]}
          />
        </div>
      </div>

      {/* SUB-VIEW 1: PIPELINE WORKSPACE */}
      {pipelineSubView === 'workspace' && (
        <div className="space-y-4">
          {/* Pipeline Launcher Panel */}
          <div className="panel-surface rounded-2xl p-5 space-y-3.5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div>
                <h3 className="typo-h2">Governed 3-Stage Agent Pipeline</h3>
                <p className="text-[12px] text-[#585B60] dark:text-[#989690] font-sans">
                  Analyst &rarr; Mentor &rarr; Scheduler with PII protection and persistent traces.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-4">
                <label className="block typo-label mb-1">Dataset / Document</label>
                <select
                  value={targetDocId}
                  onChange={(e) => setTargetDocId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl panel-input text-[12px] focus:outline-none focus:border-[#E84D1C]"
                >
                  {documents.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.fileType.toUpperCase()} &middot; {d.localLock ? 'PII Locked' : 'Public'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-6">
                <label className="block typo-label mb-1">Focus Objective</label>
                <input
                  type="text"
                  value={cohortFocus}
                  onChange={(e) => setCohortFocus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl panel-input text-[12px] focus:outline-none focus:border-[#E84D1C]"
                />
              </div>

              <div className="md:col-span-2 flex items-end glisse-shell">
                <GlisseButton
                  variant="filled"
                  size="sm"
                  tint="#E84D1C"
                  onClick={handleRunPipeline}
                  disabled={isRunning || !targetDocId}
                  loading={isRunning}
                  className="tactile-press w-full !min-h-[38px] !px-3.5 !py-1.5 !h-auto !text-[12px] !font-semibold !text-white cursor-pointer whitespace-nowrap"
                >
                  <span className="flex items-center justify-center gap-1.5">
                    {!isRunning && <Play className="w-3 h-3 fill-current" />}
                    <span>{isRunning ? 'Running...' : 'Run Pipeline'}</span>
                  </span>
                </GlisseButton>
              </div>
            </div>

            {/* 3-Step Progression Stepper */}
            <div className="space-y-2.5 pt-3 border-t editorial-hairline">
              <div className="h-[2px] w-full bg-[#121417]/10 dark:bg-[#F3EFEA]/10 overflow-hidden">
                <div
                  className="h-full bg-[#E84D1C] dark:bg-[#FF5C28] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{
                    width: isRunning
                      ? `${Math.min(100, Math.round((runningStep / 3) * 100))}%`
                      : activeRun
                      ? '100%'
                      : '0%',
                  }}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {stepperStages.map((s) => {
                  const completedStage = activeRun?.stages.find((st) => st.stage === s.key);
                  const isActiveNow = isRunning && runningStep === s.step;
                  const isDoneNow = isRunning ? runningStep > s.step : Boolean(completedStage);
                  return (
                    <div
                      key={s.key}
                      className={`px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors ${
                        isActiveNow
                          ? 'obsidian-stage'
                          : isDoneNow
                          ? 'surface-concrete border border-[#E84D1C]/35 dark:border-[#FF5C28]/35'
                          : 'surface-concrete border editorial-hairline opacity-75'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`text-[12px] font-semibold truncate font-display ${
                            isActiveNow ? 'text-[#F3EFEA]' : 'text-[#121417] dark:text-[#F3EFEA]'
                          }`}
                        >
                          {s.label}
                        </div>
                        <div
                          className={`text-[10px] font-mono truncate ${
                            isActiveNow ? 'text-[#989690]' : 'text-[#585B60] dark:text-[#989690]'
                          }`}
                        >
                          {completedStage && !isRunning
                            ? `${completedStage.modelId} &middot; ${completedStage.latencyMs}ms`
                            : s.sub}
                        </div>
                      </div>
                      {isActiveNow ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF5C28] shrink-0" />
                      ) : isDoneNow ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28] shrink-0" />
                      ) : (
                        <span className="tag-transparent text-[10px] font-mono text-[#585B60] dark:text-[#989690] shrink-0">
                          Idle
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Active Run Summary & 3 Stages */}
          {activeRun ? (
            <div className="space-y-4 follow-through">
              <div className="surface-concrete rounded-xl border editorial-hairline px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 flex-wrap text-[11px]">
                  <span className="text-[12px] font-bold text-[#121417] dark:text-[#F3EFEA] flex items-center gap-1.5 font-display">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                    {activeRun.datasetName}
                  </span>
                  <span className="text-[#121417]/20 dark:text-[#F3EFEA]/20">|</span>
                  <span className="font-mono tabular-nums text-[#121417] dark:text-[#F3EFEA]">
                    {formatUsd(activeRun.totalCost)}
                  </span>
                  <span className="text-[#585B60] dark:text-[#989690]">&middot;</span>
                  <span className="tag-transparent font-mono tabular-nums text-[#E84D1C] dark:text-[#FF5C28] font-semibold">
                    {activeRun.costSavingsPercent}% Saved
                  </span>
                  <span className="text-[#585B60] dark:text-[#989690]">&middot;</span>
                  <span className="font-mono tabular-nums text-[#585B60] dark:text-[#989690]">
                    {activeRun.totalLatencyMs} ms
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="tag-transparent inline-flex items-center gap-1 text-[11px] font-mono font-medium underline underline-offset-4 text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] dark:hover:text-[#FF5C28] cursor-pointer shrink-0 transition-colors"
                >
                  <Download className="w-3 h-3" />
                  <span>Export (.md)</span>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
                {activeRun.stages.map((st) => {
                  const selectedOverride = stageOverrideSelection[st.stage] || st.modelId;
                  const isStageUpdating = overridingStage === st.stage;
                  const isScheduler = st.stage === 'scheduler';
                  return (
                    <div
                      key={st.stage}
                      className="panel-surface rounded-2xl p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-1.5 border-b editorial-hairline pb-2">
                          <div>
                            <h4 className="font-display text-sm font-bold text-[#121417] dark:text-[#F3EFEA]">
                              {st.title}
                            </h4>
                            <p className="text-[11px] text-[#585B60] dark:text-[#989690] font-sans">
                              {st.roleDescription}
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {isScheduler && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditingSchedule) {
                                    handleSaveEditedSchedule();
                                  } else {
                                    setEditedScheduleText(st.output);
                                    setIsEditingSchedule(true);
                                  }
                                }}
                                title={isEditingSchedule ? 'Save schedule edits' : 'Edit schedule'}
                                className={`p-1 rounded-lg panel-well text-[#121417] dark:text-[#F3EFEA] hover:border-[#E84D1C]/50 cursor-pointer transition-colors ${
                                  scheduleSavedPulse ? 'pulse-confirm' : ''
                                }`}
                              >
                                {isEditingSchedule ? (
                                  <span className="icon-crossfade inline-flex">
                                    <Check className="w-3 h-3 text-[#E84D1C] dark:text-[#FF5C28]" />
                                  </span>
                                ) : (
                                  <Pencil className="w-3 h-3" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleInspectStageTrace(st.traceId, st.stage)}
                              disabled={loadingTraceStage === st.stage}
                              title="Inspect or override trace"
                              className="tag-transparent inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-mono font-semibold text-[#E84D1C] dark:text-[#FF5C28] hover:underline cursor-pointer"
                            >
                              {loadingTraceStage === st.stage ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <ExternalLink className="w-3 h-3" />
                              )}
                              <span>Trace</span>
                            </button>
                          </div>
                        </div>

                        <div className="text-[11px] text-[#585B60] dark:text-[#989690] space-y-1 font-mono tabular-nums">
                          <div className="flex items-center justify-between">
                            <span>Model:</span>
                            <span className="font-semibold text-[#121417] dark:text-[#F3EFEA] truncate max-w-[140px]">
                              {st.modelId}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span>Score / Cost:</span>
                            <span>
                              {st.complexityScore}/100 &middot; {formatUsd(st.cost)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span>Privacy / Latency:</span>
                            <span className="tag-transparent flex items-center gap-1 text-[#E84D1C] dark:text-[#FF5C28] font-medium">
                              <ShieldCheck className="w-3 h-3" />
                              {st.privacyPosture === 'zero_egress_local'
                                ? 'Local'
                                : st.privacyPosture === 'pii_anonymized_cloud'
                                ? `Masked (${st.maskedTokenCount})`
                                : 'Cloud'}{' '}
                              &middot; {st.latencyMs}ms
                            </span>
                          </div>
                        </div>

                        {isScheduler && isEditingSchedule ? (
                          <textarea
                            value={editedScheduleText}
                            onChange={(e) => setEditedScheduleText(e.target.value)}
                            rows={8}
                            className="w-full font-sans text-[12px] leading-snug panel-input rounded-xl p-2.5 focus:outline-none focus:border-[#E84D1C]"
                          />
                        ) : (
                          <pre className="whitespace-pre-wrap font-sans text-[12px] leading-relaxed text-[#121417] dark:text-[#F3EFEA] pt-2.5 border-t editorial-hairline">
                            {st.output}
                          </pre>
                        )}
                      </div>

                      {/* Per-Stage Manual Override Control */}
                      <div className="pt-2.5 border-t editorial-hairline flex items-center gap-1.5">
                        <select
                          value={selectedOverride}
                          onChange={(e) =>
                            setStageOverrideSelection((prev) => ({
                              ...prev,
                              [st.stage]: e.target.value,
                            }))
                          }
                          className="flex-1 min-w-0 px-2 py-1.5 rounded-lg panel-input text-[11px] font-mono"
                        >
                          {models.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.id} ({m.isLocal ? '$0' : `$${m.inputCostPer1M}`})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleOverrideStage(st.stage)}
                          disabled={isStageUpdating || selectedOverride === st.modelId}
                          className="px-2.5 py-1.5 rounded-lg border editorial-hairline hover:border-[#E84D1C]/60 text-[#121417] dark:text-[#F3EFEA] text-[11px] font-mono font-medium disabled:opacity-40 cursor-pointer whitespace-nowrap flex items-center gap-1 transition-colors"
                        >
                          {isStageUpdating ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3 h-3" />
                          )}
                          <span>Re-Run</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="panel-surface rounded-2xl p-8 text-center space-y-2">
              <GitBranch className="w-5 h-5 mx-auto text-[#E84D1C] dark:text-[#FF5C28]" />
              <div className="typo-h2">Ready to Run 3-Stage Pipeline</div>
              <p className="text-[12px] text-[#585B60] dark:text-[#989690] max-w-md mx-auto font-sans">
                Select a dataset and click Run Pipeline to execute Analyst, Mentor, and Scheduler stages with persisted traces.
              </p>
            </div>
          )}
        </div>
      )}

      {/* SUB-VIEW 2: PERSISTED HISTORY & STAGE LOGS */}
      {pipelineSubView === 'history' && (
        <div className="panel-surface rounded-2xl p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b editorial-hairline">
            <div>
              <h4 className="typo-h2 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                <span>Persisted Agent History</span>
              </h4>
              {historySummary && (
                <div className="text-[11px] font-mono tabular-nums text-[#585B60] dark:text-[#989690] mt-0.5">
                  {historySummary.totalAgentRuns} runs &middot; {historySummary.totalAgentLogs} logs &middot; Spent {formatUsd(historySummary.totalAgentCost)} &middot; Saved {formatUsd(historySummary.totalCostSaved)}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap glisse-shell">
              <div className="relative">
                <Search className="w-3 h-3 text-[#585B60] dark:text-[#989690] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search history..."
                  className="pl-7 pr-2.5 py-1.5 rounded-lg panel-input text-[12px] w-44 focus:outline-none focus:border-[#E84D1C]"
                />
              </div>

              <GlisseSegmented
                size="sm"
                value={historyView}
                onValueChange={(val) => setHistoryView(val as 'runs' | 'logs')}
                items={[
                  { value: 'runs', label: `Runs (${historyRuns.length})` },
                  { value: 'logs', label: `Logs (${agentLogs.length})` },
                ]}
              />
            </div>
          </div>

          {historyView === 'runs' ? (
            historyRuns.length === 0 ? (
              <div className="py-6 text-center text-xs font-mono text-[#585B60] dark:text-[#989690]">
                No saved pipeline runs match your filter.
              </div>
            ) : (
              <div className="divide-y editorial-hairline">
                {historyRuns.slice(0, 12).map((r) => (
                  <button
                    key={r.id}
                    onClick={() => handleSelectRun(r)}
                    className={`tactile-press w-full py-2.5 px-3 text-left transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-1 cursor-pointer rounded-lg ${
                      activeRun?.id === r.id
                        ? 'bg-[#121417]/[0.06] dark:bg-[#F3EFEA]/[0.08]'
                        : 'hover:bg-[#121417]/[0.03] dark:hover:bg-[#F3EFEA]/[0.04]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[12px] font-medium text-[#121417] dark:text-[#F3EFEA] truncate font-sans">
                        {r.datasetName} &mdash; {r.cohortFocus}
                      </div>
                      <div className="text-[10px] text-[#585B60] dark:text-[#989690] font-mono tabular-nums flex items-center gap-1 mt-0.5">
                        <Clock className="w-2.5 h-2.5 shrink-0" />
                        <span>
                          {new Date(r.createdAt).toLocaleString()} &middot; {r.privacyMode}
                        </span>
                      </div>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-[#E84D1C] dark:text-[#FF5C28] font-semibold shrink-0">
                      {formatUsd(r.totalCost)} ({r.costSavingsPercent}% saved)
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : agentLogs.length === 0 ? (
            <div className="py-6 text-center text-xs font-mono text-[#585B60] dark:text-[#989690]">
              No granular stage logs recorded yet.
            </div>
          ) : (
            <div className="divide-y editorial-hairline">
              {agentLogs.slice(0, 15).map((log) => (
                <div
                  key={log.id}
                  className="py-2.5 px-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[11px]"
                >
                  <div className="min-w-0">
                    <div className="text-[12px] font-medium text-[#121417] dark:text-[#F3EFEA] flex items-center gap-1 flex-wrap font-sans">
                      <span>{log.title}</span>
                      <span className="text-[#585B60] dark:text-[#989690]">&middot;</span>
                      <span className="font-mono text-[11px] text-[#121417] dark:text-[#F3EFEA]">
                        {log.modelId}
                      </span>
                      {log.isOverridden && (
                        <span className="tag-transparent text-[10px] font-mono text-[#E84D1C] dark:text-[#FF5C28]">
                          (Overridden)
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#585B60] dark:text-[#989690] truncate font-sans">
                      {log.datasetName} &middot; {log.outputPreview}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 font-mono text-[11px] tabular-nums text-[#585B60] dark:text-[#989690]">
                    <span>{log.latencyMs}ms</span>
                    <span>&middot;</span>
                    <span>{formatUsd(log.cost)}</span>
                    {log.traceId && (
                      <button
                        onClick={() => handleInspectStageTrace(log.traceId!, log.id)}
                        className="tag-transparent text-[#E84D1C] dark:text-[#FF5C28] hover:underline cursor-pointer"
                      >
                        Trace
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

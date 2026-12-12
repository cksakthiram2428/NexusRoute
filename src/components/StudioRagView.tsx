import React, { useState, useEffect } from 'react';
import {
  FileText,
  Send,
  ShieldCheck,
  ExternalLink,
  BookOpen,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Trash2,
} from 'lucide-react';
import { Button as GlisseButton, SegmentedControl as GlisseSegmented } from 'glisse';
import { authFetch } from '../lib/firebase';
import {
  ExecutionTrace,
  RagQueryResult,
  StudioDocument,
  StudioPrivacyMode,
} from '../types/router';
import { formatUsd } from '../lib/pricing';

interface IndexedChunkPreview {
  id: string;
  chunkIndex: number;
  locationLabel: string;
  content: string;
  redactedContent: string;
  hasPii: boolean;
  hasEmbedding: boolean;
}

interface StudioRagViewProps {
  document: StudioDocument | null;
  privacyMode: StudioPrivacyMode;
  onChangePrivacyMode: (mode: StudioPrivacyMode) => void;
  onInspectTrace: (trace: ExecutionTrace) => void;
  onSystemRefresh: () => void;
  onLoadSamples: () => Promise<void>;
}

const SAMPLE_RAG_QUESTIONS = [
  'How many days of Casual Leave and Medical Leave are faculty entitled to per year?',
  'When are students enrolled in the 4-week Remedial Cohort and what pass marks apply?',
  'What does the AI Governance Policy say about uploading student names and marks?',
];

export const StudioRagView: React.FC<StudioRagViewProps> = ({
  document,
  privacyMode,
  onChangePrivacyMode,
  onInspectTrace,
  onSystemRefresh,
  onLoadSamples,
}) => {
  const [question, setQuestion] = useState(SAMPLE_RAG_QUESTIONS[0]);
  const [topK, setTopK] = useState(4);
  const [ragSubView, setRagSubView] = useState<'ask' | 'passages'>('ask');
  const [isSearching, setIsSearching] = useState(false);
  const [thread, setThread] = useState<RagQueryResult[]>([]);
  const [activeTurnIdx, setActiveTurnIdx] = useState<number>(0);
  const [expandedChunkId, setExpandedChunkId] = useState<string | null>(null);
  const [indexedChunks, setIndexedChunks] = useState<IndexedChunkPreview[]>([]);
  const [loadingChunks, setLoadingChunks] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setThread([]);
    setActiveTurnIdx(0);
    setRagSubView('ask');
    setIndexedChunks([]);
  }, [document?.id]);

  const handleSwitchSubView = async (mode: 'ask' | 'passages') => {
    setRagSubView(mode);
    if (mode === 'passages' && document && indexedChunks.length === 0) {
      setLoadingChunks(true);
      try {
        const res = await authFetch(`/api/studio/documents/${document.id}/chunks`);
        if (res.ok) {
          const data = await res.json();
          setIndexedChunks(data.chunks || []);
        }
      } catch (err) {
        console.error('Failed to load indexed chunks:', err);
      } finally {
        setLoadingChunks(false);
      }
    }
  };

  if (!document) {
    return (
      <div className="py-12 px-6 border-y editorial-hairline text-center space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-[#121417] dark:bg-[#F3EFEA] text-[#F3EFEA] dark:text-[#121417] flex items-center justify-center mx-auto">
          <BookOpen className="w-6 h-6" />
        </div>
        <div className="max-w-md mx-auto space-y-2">
          <h3 className="typo-h2">No Document Selected for RAG</h3>
          <p className="text-[13px] text-[#585B60] dark:text-[#989690] leading-relaxed font-sans">
            Upload a PDF, DOCX, TXT, or spreadsheet in the Document Vault—or load the sample Faculty Handbook—to run hybrid privacy-aware retrieval and multi-turn document chat.
          </p>
        </div>
        <div className="glisse-shell inline-flex">
          <GlisseButton
            variant="filled"
            size="sm"
            tint="#E84D1C"
            onClick={onLoadSamples}
            className="!px-5 !py-2.5 !min-h-[42px] !h-auto !text-[13px] !font-semibold !text-white cursor-pointer"
          >
            Load Sample Faculty Handbook
          </GlisseButton>
        </div>
      </div>
    );
  }

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!question.trim()) return;
    setIsSearching(true);
    setErrorMsg(null);
    setRagSubView('ask');
    try {
      const res = await authFetch('/api/studio/rag/query', {
        method: 'POST',
        body: JSON.stringify({
          documentId: document.id,
          question: question.trim(),
          privacyMode,
          topK,
        }),
      });
      const data = (await res.json()) as RagQueryResult & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Document search failed');

      setThread((prev) => [data, ...prev]);
      setActiveTurnIdx(0);
      if (data.citations?.[0]) {
        setExpandedChunkId(data.citations[0].chunkId);
      }
      onSystemRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setIsSearching(false);
    }
  };

  const activeResult = thread[activeTurnIdx] || null;

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="p-3 rounded-xl bg-[#E84D1C]/10 border border-[#E84D1C]/35 text-[12px] text-[#B91C1C] dark:text-[#FF8A65] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#E84D1C] dark:text-[#FF5C28]" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Document Metadata & Sub-View Control Bar */}
      <div className="surface-concrete rounded-2xl border editorial-hairline px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28] shrink-0" />
            <h3 className="typo-h2 truncate">{document.name}</h3>
          </div>
          <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-[#585B60] dark:text-[#989690]">
            <span className="tag-transparent font-mono uppercase">{document.fileType}</span>
            <span aria-hidden="true">&middot;</span>
            <span className="tabular-nums font-mono">{document.chunkCount} chunks</span>
            <span aria-hidden="true">&middot;</span>
            <span className="font-sans">
              {document.hasEmbeddings ? 'Hybrid Vector + BM25' : 'Local BM25'}
            </span>
            <span aria-hidden="true">&middot;</span>
            <span className="tag-transparent inline-flex items-center gap-1 font-mono font-semibold text-[#E84D1C] dark:text-[#FF5C28]">
              <ShieldCheck className="w-3 h-3" />
              {document.localLock ? 'PII Locked' : 'Standard'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0 glisse-shell">
          <GlisseSegmented
            size="sm"
            value={ragSubView}
            onValueChange={(val) => handleSwitchSubView(val as 'ask' | 'passages')}
            items={[
              { value: 'ask', label: 'Ask Document' },
              { value: 'passages', label: `Passages (${document.chunkCount})` },
            ]}
          />

          <select
            value={topK}
            onChange={(e) => setTopK(Number(e.target.value))}
            className="px-2 py-1.5 rounded-lg panel-input text-[11px] font-mono"
            aria-label="Top K Passages"
          >
            <option value={2}>Top 2</option>
            <option value={4}>Top 4</option>
            <option value={6}>Top 6</option>
          </select>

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

      {/* SUB-VIEW 1: ASK DOCUMENT & GROUNDED CITATIONS */}
      {ragSubView === 'ask' && (
        <div className="space-y-4">
          <div className="panel-surface rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {SAMPLE_RAG_QUESTIONS.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setQuestion(q)}
                  className="tag-transparent text-left text-[11px] font-mono underline underline-offset-4 text-[#585B60] dark:text-[#989690] hover:text-[#E84D1C] dark:hover:text-[#FF5C28] transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5 glisse-shell">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask any question grounded in this document..."
                className="flex-1 px-3.5 py-2.5 rounded-xl panel-input text-[12px] focus:outline-none focus:border-[#E84D1C] dark:focus:border-[#FF5C28]"
              />
              <GlisseButton
                type="submit"
                variant="filled"
                size="sm"
                tint="#E84D1C"
                disabled={isSearching || !question.trim()}
                loading={isSearching}
                className="tactile-press !min-h-[38px] !px-4 !py-1.5 !h-auto !text-[12px] !font-semibold !text-white cursor-pointer whitespace-nowrap shrink-0"
              >
                <span className="flex items-center gap-1.5">
                  {!isSearching && <Send className="w-3.5 h-3.5" />}
                  <span>{isSearching ? 'Retrieving...' : 'Search & Answer'}</span>
                </span>
              </GlisseButton>
            </form>
          </div>

          {thread.length > 0 && activeResult ? (
            <div className="space-y-4 follow-through">
              {thread.length > 1 && (
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {thread.map((turn, idx) => (
                      <button
                        key={turn.trace.id}
                        onClick={() => {
                          setActiveTurnIdx(idx);
                          if (turn.citations[0]) setExpandedChunkId(turn.citations[0].chunkId);
                        }}
                        className={`tactile-press px-2.5 py-1 rounded-lg text-[11px] font-mono whitespace-nowrap cursor-pointer border transition-colors ${
                          idx === activeTurnIdx
                            ? 'bg-[#E84D1C] dark:bg-[#FF5C28] text-white border-transparent font-semibold'
                            : 'panel-well text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA]'
                        }`}
                      >
                        Turn {thread.length - idx}: {turn.question.slice(0, 28)}
                        {turn.question.length > 28 ? '...' : ''}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => {
                      setThread([]);
                      setActiveTurnIdx(0);
                    }}
                    className="tag-transparent inline-flex items-center gap-1 text-[11px] font-mono text-[#585B60] dark:text-[#989690] hover:text-[#E84D1C] dark:hover:text-[#FF5C28] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div
                  key={activeResult.trace.id}
                  className="lg:col-span-7 obsidian-stage follow-through rounded-[18px] p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap border-b border-white/10 pb-2.5">
                    <div className="space-y-0.5">
                      <h4 className="font-display text-base font-bold text-[#F3EFEA]">
                        Grounded RAG Answer
                      </h4>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#989690] flex-wrap font-mono tabular-nums">
                        <span className="text-[#F3EFEA]">{activeResult.trace.selectedModelId}</span>
                        <span>&middot;</span>
                        <span>{activeResult.trace.totalLatencyMs} ms</span>
                        <span>&middot;</span>
                        <span>{formatUsd(activeResult.trace.totalCost)}</span>
                        <span>&middot;</span>
                        <span className="tag-transparent text-[#FF5C28] font-medium">
                          {activeResult.privacyModeUsed === 'strict_local'
                            ? 'Local ($0)'
                            : activeResult.privacyModeUsed === 'anonymized_cloud'
                            ? `Masked (${activeResult.maskedTokenCount} PII)`
                            : 'Cloud'}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={() => onInspectTrace(activeResult.trace)}
                      className="tag-transparent inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-[#FF5C28] hover:underline cursor-pointer shrink-0"
                    >
                      <span>Inspect Trace</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="text-[12px] font-semibold text-[#989690] font-sans">
                    Q: {activeResult.question}
                  </div>

                  <pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-[#F3EFEA]">
                    {activeResult.answer}
                  </pre>
                </div>

                <div className="lg:col-span-5 panel-surface rounded-2xl p-5 space-y-2.5">
                  <div className="flex items-center justify-between border-b editorial-hairline pb-2">
                    <h4 className="typo-h2">Source Citations</h4>
                    <span className="tag-transparent text-[11px] font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
                      {activeResult.citations.length} matched
                    </span>
                  </div>

                  <div className="divide-y editorial-hairline">
                    {activeResult.citations.map((cit, i) => {
                      const isExpanded = expandedChunkId === cit.chunkId;
                      return (
                        <div key={cit.chunkId} className="py-1.5">
                          <button
                            onClick={() => setExpandedChunkId(isExpanded ? null : cit.chunkId)}
                            className="w-full py-1.5 flex items-center justify-between text-left cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-[12px] font-semibold text-[#121417] dark:text-[#F3EFEA] truncate font-sans">
                                Source {i + 1} &middot; {cit.locationLabel}
                              </div>
                              <div className="text-[10px] font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
                                Match {(cit.similarityScore * 100).toFixed(0)}% &middot;{' '}
                                {cit.matchMethod === 'hybrid_embedding_bm25' ? 'Hybrid Vector' : 'BM25 Local'}
                              </div>
                            </div>
                            <span
                              key={isExpanded ? 'up' : 'down'}
                              className="icon-crossfade inline-flex shrink-0"
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 text-[#585B60] dark:text-[#989690]" />
                              )}
                            </span>
                          </button>
                          {isExpanded && (
                            <div className="follow-through pb-2 pt-1 text-[12px] text-[#585B60] dark:text-[#989690] leading-relaxed whitespace-pre-wrap font-sans">
                              {cit.content}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="panel-surface rounded-2xl p-5 space-y-2.5">
              <div className="typo-label">Extracted Document Extract</div>
              <pre className="whitespace-pre-wrap font-sans text-[12.5px] text-[#585B60] dark:text-[#989690] leading-relaxed border-t editorial-hairline pt-3">
                {document.rawPreview}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* SUB-VIEW 2: INDEXED PASSAGES INSPECTOR */}
      {ragSubView === 'passages' && (
        <div className="panel-surface rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b editorial-hairline">
            <h4 className="typo-h2">Indexed Passages ({indexedChunks.length})</h4>
            <span className="tag-transparent text-[11px] font-mono text-[#585B60] dark:text-[#989690]">
              BM25 &amp; embedding status
            </span>
          </div>
          {loadingChunks ? (
            <div className="py-6 text-center text-xs font-mono text-[#585B60] dark:text-[#989690]">
              Loading passages...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
              {indexedChunks.map((ch) => (
                <div
                  key={ch.id}
                  className="p-3.5 rounded-xl panel-well text-[11px] space-y-1.5"
                >
                  <div className="flex items-center justify-between font-mono text-[#585B60] dark:text-[#989690]">
                    <span className="font-semibold text-[#121417] dark:text-[#F3EFEA]">
                      {ch.locationLabel}
                    </span>
                    <span className="tag-transparent">
                      {ch.hasPii ? 'Redacted' : 'Clean'} &middot;{' '}
                      {ch.hasEmbedding ? 'Vector' : 'BM25'}
                    </span>
                  </div>
                  <p className="text-[12px] text-[#585B60] dark:text-[#989690] whitespace-pre-wrap font-sans leading-relaxed">
                    {document.localLock ? ch.redactedContent : ch.content}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

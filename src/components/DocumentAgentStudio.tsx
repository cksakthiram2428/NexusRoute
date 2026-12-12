import React, { useState, useEffect } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Trash2,
  ShieldCheck,
  Database,
  FolderOpen,
  AlertTriangle,
} from 'lucide-react';
import { SegmentedControl as GlisseSegmented } from 'glisse';
import { ActiveTab } from './Header';
import { TopPanelBar, BottomNextStep } from './PanelNavigation';
import { LayeredRevealCurtain } from './LayeredRevealCurtain';
import { WorkspaceAuthGate } from './WorkspaceAuthGate';
import { StudioFileUpload } from './StudioFileUpload';
import { StudioSpreadsheetView } from './StudioSpreadsheetView';
import { StudioRagView } from './StudioRagView';
import { StudioAgentPipelineView } from './StudioAgentPipelineView';
import { authFetch } from '../lib/firebase';
import { UserSession } from './LoginPage';
import {
  ExecutionTrace,
  ModelSpec,
  StudioDocument,
  StudioPrivacyMode,
} from '../types/router';

interface DocumentAgentStudioProps {
  models: ModelSpec[];
  currentUser: UserSession | null;
  authInitialized: boolean;
  onSignIn: () => Promise<void>;
  onInspectTrace: (trace: ExecutionTrace) => void;
  onSystemRefresh: () => void;
  onNavigate: (tab: ActiveTab) => void;
}

type StudioMode = 'spreadsheet' | 'rag' | 'agents';

export const DocumentAgentStudio: React.FC<DocumentAgentStudioProps> = ({
  models,
  currentUser,
  authInitialized,
  onSignIn,
  onInspectTrace,
  onSystemRefresh,
  onNavigate,
}) => {
  const [documents, setDocuments] = useState<StudioDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [activeMode, setActiveMode] = useState<StudioMode>('spreadsheet');
  const [privacyMode, setPrivacyMode] = useState<StudioPrivacyMode>('auto');
  const [vaultFilter, setVaultFilter] = useState<'all' | 'pii' | 'sheets' | 'docs'>('all');
  const [isLoadingDocs, setIsLoadingDocs] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const loadDocuments = async (preferDocId?: string) => {
    if (!currentUser) {
      setDocuments([]);
      setIsLoadingDocs(false);
      return;
    }

    setIsLoadingDocs(true);
    try {
      const res = await authFetch('/api/studio/documents');
      if (res.ok) {
        const data = await res.json();
        const docs: StudioDocument[] = data.documents || [];
        setDocuments(docs);

        if (preferDocId && docs.some((d) => d.id === preferDocId)) {
          setSelectedDocId(preferDocId);
        } else if (!selectedDocId || !docs.some((d) => d.id === selectedDocId)) {
          const firstSheet = docs.find((d) => Boolean(d.sheetSummary));
          setSelectedDocId(firstSheet?.id || docs[0]?.id || null);
        }
      }
    } catch (err) {
      console.error('Failed to fetch studio documents:', err);
    } finally {
      setIsLoadingDocs(false);
    }
  };

  useEffect(() => {
    if (authInitialized && currentUser) {
      loadDocuments();
    } else if (authInitialized && !currentUser) {
      setDocuments([]);
      setSelectedDocId(null);
      setIsLoadingDocs(false);
    }
  }, [authInitialized, currentUser?.email]);

  if (authInitialized && !currentUser) {
    return (
      <WorkspaceAuthGate
        currentTab="studio"
        overline="07 / Document & Agent Studio"
        title="Document & Agent Studio"
        description="Upload spreadsheets or policy documents for zero-cost pre-compute analytics, privacy-enforced RAG retrieval, and governed 3-stage multi-agent execution."
        onSignIn={onSignIn}
        onNavigate={onNavigate}
      />
    );
  }

  const selectedDoc = documents.find((d) => d.id === selectedDocId) || null;

  const handleSelectDoc = (doc: StudioDocument) => {
    setSelectedDocId(doc.id);
    if (doc.sheetSummary && activeMode === 'rag') {
      setActiveMode('spreadsheet');
    } else if (!doc.sheetSummary && activeMode === 'spreadsheet') {
      setActiveMode('rag');
    }
  };

  const handleUploadComplete = async (uploaded: StudioDocument) => {
    setUploadError(null);
    await loadDocuments(uploaded.id);
    if (uploaded.sheetSummary) {
      setActiveMode('spreadsheet');
    } else {
      setActiveMode('rag');
    }
  };

  const handleLoadSamples = async () => {
    setIsUploading(true);
    setUploadError(null);
    try {
      const res = await authFetch('/api/studio/documents/load-samples', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load samples');
      const docs: StudioDocument[] = data.documents || [];
      setDocuments(docs);
      const target =
        activeMode === 'rag'
          ? docs.find((d) => !d.sheetSummary) || docs[0]
          : docs.find((d) => Boolean(d.sheetSummary)) || docs[0];
      if (target) setSelectedDocId(target.id);
    } catch (err: any) {
      setUploadError(err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteDoc = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await authFetch(`/api/studio/documents/${id}`, { method: 'DELETE' });
      if (res.ok) {
        const data = await res.json();
        const remaining: StudioDocument[] = data.documents || [];
        setDocuments(remaining);
        if (selectedDocId === id) {
          setSelectedDocId(remaining[0]?.id || null);
        }
      }
    } catch (err) {
      console.error('Delete failed:', err);
    }
  };

  const filteredDocs = documents.filter((d) => {
    if (vaultFilter === 'pii') return d.localLock || d.sensitivity === 'confidential_pii';
    if (vaultFilter === 'sheets') return Boolean(d.sheetSummary);
    if (vaultFilter === 'docs') return !d.sheetSummary;
    return true;
  });

  const piiLockedCount = documents.filter((d) => d.localLock).length;

  return (
    <div className="space-y-8">
      <TopPanelBar currentTab="studio" onNavigate={onNavigate} />

      <LayeredRevealCurtain className="space-y-8">
        {/* Studio Editorial Header & Mode Switcher */}
        <div
          data-curtain-item
          className="pb-6 border-b editorial-hairline flex flex-col lg:flex-row lg:items-end justify-between gap-6"
        >
          <div className="space-y-2.5 max-w-2xl">
            <div className="typo-overline flex items-center gap-2">
              <Database className="w-3.5 h-3.5" />
              <span>07 / Encrypted Document Vault</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{documents.length} Indexed</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{piiLockedCount} PII Protected</span>
            </div>
            <h1 className="typo-h1">Document &amp; Agent Studio</h1>
            <p className="typo-lead">
              Upload real spreadsheets or policy PDFs/DOCX files for zero-cost pre-compute analytics, privacy-enforced RAG retrieval, and governed 3-stage multi-agent execution.
            </p>
          </div>

          {/* Workspace Mode Segmented Control */}
          <div className="glisse-shell self-start lg:self-auto shrink-0 max-w-full overflow-x-auto">
            <GlisseSegmented
              value={activeMode}
              onValueChange={(val) => setActiveMode(val as StudioMode)}
              items={[
                { value: 'spreadsheet', label: 'Spreadsheet Analytics' },
                { value: 'rag', label: 'Document RAG' },
                { value: 'agents', label: '3-Stage Agent Pipeline' },
              ]}
            />
          </div>
        </div>

        {/* Main Two-Column Workspace: Concrete Vault Rail + Unboxed Fluid Canvas */}
        <div data-curtain-item className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Document Vault Rail */}
          <aside className="lg:col-span-3 surface-concrete rounded-[24px] border editorial-hairline p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b editorial-hairline">
              <h2 className="font-display text-base font-bold text-[#121417] dark:text-[#F3EFEA] flex items-center gap-1.5">
                <FolderOpen className="w-4 h-4 text-[#E84D1C] dark:text-[#FF5C28]" />
                <span>Document Vault</span>
              </h2>
              <button
                type="button"
                onClick={handleLoadSamples}
                disabled={isUploading}
                className="tag-transparent text-[11px] font-mono font-semibold text-[#E84D1C] dark:text-[#FF5C28] underline underline-offset-4 cursor-pointer disabled:opacity-50"
              >
                Load Samples
              </button>
            </div>

            <StudioFileUpload onUploadComplete={handleUploadComplete} />

            {uploadError && (
              <div className="p-3 rounded-xl bg-[#E84D1C]/10 border border-[#E84D1C]/35 text-xs text-[#B91C1C] dark:text-[#FF8A65] flex items-start gap-2 font-sans">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                <span>{uploadError}</span>
              </div>
            )}

            {/* Filter Bar */}
            <div className="glisse-shell">
              <GlisseSegmented
                value={vaultFilter}
                onValueChange={(val) => setVaultFilter(val as 'all' | 'pii' | 'sheets' | 'docs')}
                items={[
                  { value: 'all', label: 'All' },
                  { value: 'sheets', label: 'Sheets' },
                  { value: 'docs', label: 'Docs' },
                  { value: 'pii', label: 'PII' },
                ]}
              />
            </div>

            {/* Vault Items — Single-Elevation Hairline Rows */}
            <div className="divide-y editorial-hairline max-h-[420px] overflow-y-auto border-t editorial-hairline">
              {isLoadingDocs ? (
                <div className="space-y-2 py-4">
                  {[1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-11 flex items-center px-2 text-xs font-mono text-[#585B60] dark:text-[#989690]"
                    >
                      Loading vault record...
                    </div>
                  ))}
                </div>
              ) : filteredDocs.length === 0 ? (
                <div className="py-8 text-center text-[13px] font-mono text-[#585B60] dark:text-[#989690]">
                  No files match this filter.
                </div>
              ) : (
                filteredDocs.map((doc) => {
                  const isSelected = doc.id === selectedDocId;
                  return (
                    <div
                      key={doc.id}
                      onClick={() => handleSelectDoc(doc)}
                      className={`tactile-press py-3 px-3 rounded-xl transition-colors cursor-pointer group ${
                        isSelected
                          ? 'bg-[#121417]/[0.06] dark:bg-[#F3EFEA]/[0.08]'
                          : 'hover:bg-[#121417]/[0.03] dark:hover:bg-[#F3EFEA]/[0.04]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {doc.sheetSummary ? (
                            <FileSpreadsheet className="w-4 h-4 text-[#E84D1C] dark:text-[#FF5C28] shrink-0 mt-0.5" />
                          ) : (
                            <FileText className="w-4 h-4 text-[#121417] dark:text-[#F3EFEA] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-[#121417] dark:text-[#F3EFEA] truncate font-sans">
                              {doc.name}
                            </div>
                            <div className="text-[11px] text-[#585B60] dark:text-[#989690] flex items-center gap-1.5 flex-wrap tabular-nums mt-0.5 font-mono">
                              <span className="uppercase">{doc.fileType}</span>
                              <span>·</span>
                              <span>
                                {doc.sheetSummary
                                  ? `${doc.pageOrRowCount} rows`
                                  : `${doc.chunkCount} chunks`}
                              </span>
                              <span>·</span>
                              <span
                                className={`tag-transparent inline-flex items-center gap-0.5 ${
                                  doc.localLock
                                    ? 'text-[#E84D1C] dark:text-[#FF5C28] font-semibold'
                                    : 'text-[#585B60] dark:text-[#989690]'
                                }`}
                              >
                                {doc.localLock && <ShieldCheck className="w-3 h-3 inline" />}
                                {doc.localLock ? 'PII' : 'Public'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => handleDeleteDoc(doc.id, e)}
                          title="Delete file from vault"
                          className="p-1.5 rounded-md text-[#585B60] dark:text-[#989690] hover:text-[#E84D1C] dark:hover:text-[#FF5C28] opacity-60 group-hover:opacity-100 cursor-pointer shrink-0 transition-opacity"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Active Mode Canvas */}
          <section className="lg:col-span-9 min-w-0">
            {activeMode === 'spreadsheet' && (
              <StudioSpreadsheetView
                document={selectedDoc}
                privacyMode={privacyMode}
                onChangePrivacyMode={setPrivacyMode}
                onDocumentUpdated={(updated) => {
                  setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
                }}
                onInspectTrace={onInspectTrace}
                onSystemRefresh={onSystemRefresh}
                onLoadSamples={handleLoadSamples}
              />
            )}

            {activeMode === 'rag' && (
              <StudioRagView
                document={selectedDoc}
                privacyMode={privacyMode}
                onChangePrivacyMode={setPrivacyMode}
                onInspectTrace={onInspectTrace}
                onSystemRefresh={onSystemRefresh}
                onLoadSamples={handleLoadSamples}
              />
            )}

            {activeMode === 'agents' && (
              <StudioAgentPipelineView
                documents={documents}
                selectedDoc={selectedDoc}
                models={models}
                privacyMode={privacyMode}
                onChangePrivacyMode={setPrivacyMode}
                onInspectTrace={onInspectTrace}
                onSystemRefresh={onSystemRefresh}
              />
            )}
          </section>
        </div>
      </LayeredRevealCurtain>

      <BottomNextStep currentTab="studio" onNavigate={onNavigate} />
    </div>
  );
};

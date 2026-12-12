import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FileText,
  Loader2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { Switch as GlisseSwitch } from 'glisse';
import { anonymizePiiText, detectPiiPatterns, PiiDetectionReport } from '../lib/pii';
import { authFetch } from '../lib/firebase';
import { StudioDocument } from '../types/router';

interface ProcessingReport {
  parser: string;
  piiEntitiesDetected: number;
  sensitivity: string;
  chunksStored: number;
  rowsOrPages: number;
  anonymizedOnStore: boolean;
  persistedToVault?: boolean;
}

interface StudioFileUploadProps {
  onUploadComplete: (doc: StudioDocument) => Promise<void> | void;
}

const ACCEPTED_EXTENSIONS = /\.(pdf|xlsx|xls|csv|docx|txt|md)$/i;
const TEXT_READABLE_EXT = /\.(csv|txt|md)$/i;
const MAX_SIZE_BYTES = 12 * 1024 * 1024;

export const StudioFileUpload: React.FC<StudioFileUploadProps> = ({ onUploadComplete }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [anonymizeOnStore, setAnonymizeOnStore] = useState(false);
  const [stage, setStage] = useState<'idle' | 'parsing' | 'anonymizing' | 'storing' | 'done'>('idle');
  const [activeFileName, setActiveFileName] = useState<string | null>(null);
  const [clientPiiPrecheck, setClientPiiPrecheck] = useState<PiiDetectionReport | null>(null);
  const [lastReport, setLastReport] = useState<{
    document: StudioDocument;
    report?: ProcessingReport;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [fileSize, setFileSize] = useState<number>(0);
  const estimatedSeconds = Math.max(2, Math.min(20, Math.round(fileSize / (300 * 1024))));

  const processAndUploadFile = async (file: File) => {
    setErrorMsg(null);
    setLastReport(null);
    setClientPiiPrecheck(null);
    setFileSize(file.size);

    if (!ACCEPTED_EXTENSIONS.test(file.name)) {
      setErrorMsg('Unsupported format. Upload .pdf, .xlsx, .xls, .csv, .docx, or .txt.');
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      setErrorMsg('File exceeds 12 MB upload limit.');
      return;
    }

    setActiveFileName(file.name);
    setStage('parsing');

    try {
      let fileToUpload: File = file;

      if (TEXT_READABLE_EXT.test(file.name)) {
        const text = await file.text();
        setStage('anonymizing');
        const report = detectPiiPatterns(text);
        setClientPiiPrecheck(report);

        if (anonymizeOnStore && report.hasPii) {
          const scrubbed = anonymizePiiText(text);
          fileToUpload = new File([scrubbed.sanitizedText], file.name, {
            type: file.type || 'text/plain',
          });
        }
      } else {
        setStage('anonymizing');
      }

      const formData = new FormData();
      formData.append('file', fileToUpload);
      formData.append('anonymizeOnStore', String(anonymizeOnStore));

      setStage('storing');
      const res = await authFetch('/api/studio/documents/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to process and store file.');
      }

      setStage('done');
      setLastReport({
        document: data.document,
        report: data.processingReport,
      });
      await onUploadComplete(data.document);
    } catch (err: any) {
      setStage('idle');
      setErrorMsg(err.message || 'Upload failed.');
    }
  };

  const isBusy = stage === 'parsing' || stage === 'anonymizing' || stage === 'storing';

  return (
    <div className="space-y-3">
      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          const file = e.dataTransfer.files?.[0];
          if (file) processAndUploadFile(file);
        }}
        onClick={() => !isBusy && fileInputRef.current?.click()}
        className={`border border-dashed rounded-2xl p-4 text-center transition-all ${
          isBusy
            ? 'cursor-wait border-[#E84D1C] dark:border-[#FF5C28] bg-[#E84D1C]/5'
            : isDragOver
            ? 'cursor-pointer border-[#E84D1C] dark:border-[#FF5C28] ring-1 ring-[#E84D1C]/30 bg-[#E84D1C]/5 scale-[1.01]'
            : 'cursor-pointer border-[#121417]/20 dark:border-[#F3EFEA]/20 hover:border-[#E84D1C] dark:hover:border-[#FF5C28] tactile-press'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.xlsx,.xls,.csv,.docx,.txt,.md"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) processAndUploadFile(f);
            e.target.value = '';
          }}
        />

        {isBusy ? (
          <div className="space-y-1.5 py-1">
            <Loader2 className="w-5 h-5 animate-spin mx-auto text-[#E84D1C] dark:text-[#FF5C28]" />
            <div className="text-[13px] font-semibold text-[#121417] dark:text-[#F3EFEA] truncate px-2 font-sans">
              {activeFileName}
            </div>
            <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690]">
              {stage === 'parsing' && `1/3 · Extracting structure (~${estimatedSeconds}s)...`}
              {stage === 'anonymizing' && '2/3 · Running PII regex anonymizer...'}
              {stage === 'storing' && `3/3 · Indexing & saving (~${Math.max(1, estimatedSeconds - 1)}s)...`}
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center justify-center gap-2 text-[#585B60] dark:text-[#989690]">
              <FileSpreadsheet className="w-4 h-4 text-[#121417] dark:text-[#F3EFEA]" />
              <Upload className="w-4 h-4 text-[#E84D1C] dark:text-[#FF5C28]" />
              <FileText className="w-4 h-4 text-[#121417] dark:text-[#F3EFEA]" />
            </div>
            <div className="text-[13px] font-semibold text-[#121417] dark:text-[#F3EFEA] font-display">
              Upload PDF or Excel Workbook
            </div>
            <div className="text-[11px] text-[#585B60] dark:text-[#989690] font-mono">
              PDF · XLSX · CSV · DOCX · TXT (max 12 MB)
            </div>
          </div>
        )}
      </div>

      {/* Strict On-Disk Redaction Option */}
      <div className="flex items-center justify-between gap-2 py-2.5 border-y editorial-hairline text-xs text-[#585B60] dark:text-[#989690] glisse-shell">
        <span className="flex items-center gap-1.5 font-sans">
          <ShieldCheck className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28] shrink-0" />
          <span>Store strictly anonymized text</span>
        </span>
        <GlisseSwitch
          aria-label="Store strictly anonymized text"
          checked={anonymizeOnStore}
          onCheckedChange={setAnonymizeOnStore}
        />
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-xl bg-[#E84D1C]/10 border border-[#E84D1C]/35 text-xs text-[#B91C1C] dark:text-[#FF8A65] flex items-start gap-1.5 font-sans">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#E84D1C] dark:text-[#FF5C28]" />
          <span>{errorMsg}</span>
        </div>
      )}

      {lastReport && (
        <div
          key={lastReport.document.id}
          className="p-3 rounded-xl border border-[#E84D1C]/35 bg-[#E84D1C]/[0.04] text-xs space-y-1 pulse-confirm"
        >
          <div className="flex items-center gap-1.5 font-semibold text-[#121417] dark:text-[#F3EFEA] font-sans">
            <span className="icon-crossfade inline-flex">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#E84D1C] dark:text-[#FF5C28]" />
            </span>
            <span className="truncate">Indexed in Vault: {lastReport.document.name}</span>
          </div>
          <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] flex items-center gap-1.5 flex-wrap tabular-nums">
            <Database className="w-3 h-3 shrink-0" />
            <span>{lastReport.document.chunkCount} chunks</span>
            <span>·</span>
            <span>{lastReport.document.piiSummary.totalEntities} PII flagged</span>
            {clientPiiPrecheck?.hasPii && (
              <>
                <span>·</span>
                <span>
                  {clientPiiPrecheck.counts.ssn} SSN / {clientPiiPrecheck.counts.email} email /{' '}
                  {clientPiiPrecheck.counts.phone} phone
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

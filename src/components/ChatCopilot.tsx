import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Bot,
  User,
  Trash2,
  Copy,
  Check,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { Button as GlisseButton } from 'glisse';
import { ActiveTab } from './Header';
import { WorkspaceAuthGate } from './WorkspaceAuthGate';
import { UserSession } from './LoginPage';
import { authFetch } from '../lib/firebase';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  latencyMs?: number;
  tokens?: { input: number; output: number; total: number };
  modelUsed?: string;
}

interface ChatCopilotProps {
  currentUser?: UserSession | null;
  onSignIn?: () => Promise<void>;
  onNavigate?: (tab: ActiveTab) => void;
}

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'msg-init-1',
    role: 'assistant',
    content: `Ask about decomposing multi-part prompts across Edge, Lite, and Pro tiers, calibrating policy thresholds, or enforcing PII zero-egress locks.`,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  },
];

const SUGGESTED_QUERIES = [
  'How to split a 3-part invoice processing prompt across Local and Pro tiers?',
  'Where does Gemini Flash-Lite beat Local Llama 3.2?',
  'How do I enforce HIPAA zero-egress PII locks?',
  'Compare 100k daily extractions on Edge vs Cloud.',
];

export const ChatCopilot: React.FC<ChatCopilotProps> = ({
  currentUser,
  onSignIn,
  onNavigate,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  if (!currentUser && onSignIn && onNavigate) {
    return (
      <WorkspaceAuthGate
        currentTab="chat"
        overline="08 / Architecture Copilot"
        title="NexusRoute Architecture Copilot"
        description="Sign in with your Google account to consult the high-speed copilot on prompt decomposition, cost threshold calibration, and zero-egress architecture."
        onSignIn={onSignIn}
        onNavigate={onNavigate}
      />
    );
  }

  const handleSend = async (customText?: string) => {
    const text = customText || input;
    if (!text.trim() || isLoading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    if (!customText) setInput('');
    setIsLoading(true);
    setErrorMsg(null);

    try {
      const res = await authFetch('/api/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: newMessages.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Copilot request failed.');
      }

      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        latencyMs: data.latencyMs,
        tokens: data.tokens,
        modelUsed: data.modelUsed,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to reach copilot service.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleClear = () => {
    setMessages(INITIAL_MESSAGES);
    setErrorMsg(null);
  };

  return (
    <div className="w-full lg:h-[calc(100vh-11rem)] flex flex-col justify-between gap-4">
      <div className="flex items-center justify-between gap-3 pb-3.5 border-b editorial-hairline shrink-0">
        <div className="flex items-center gap-3">
          <span className="typo-overline">Live LPU Routing Thread</span>
          <span className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
            {messages.length} msg{messages.length === 1 ? '' : 's'}
          </span>
        </div>

        <button
          type="button"
          onClick={handleClear}
          className="tag-transparent flex items-center gap-1.5 px-2.5 py-1 min-h-[32px] text-[12px] font-mono underline underline-offset-4 text-[#585B60] dark:text-[#989690] hover:text-[#E84D1C] dark:hover:text-[#FF5C28] cursor-pointer transition-colors tactile-press"
          title="Reset conversation"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Reset Thread</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-[#E84D1C]/10 border border-[#E84D1C]/35 text-[12px] text-[#E84D1C] flex items-center gap-2 shrink-0">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Chat Stream + Anchored Input Dock */}
      <div className="flex-1 min-h-0 flex flex-col justify-between gap-4">
        <div className="flex-1 min-h-[240px] space-y-3 overflow-y-auto pr-1">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-2.5 leading-snug follow-through ${
                msg.role === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              {msg.role === 'assistant' && (
                <div className="w-8 h-8 rounded-lg bg-[#121417] dark:bg-[#F3EFEA] text-[#E84D1C] dark:text-[#FF5C28] flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div
                className={`max-w-2xl rounded-2xl p-3.5 space-y-2 ${
                  msg.role === 'user'
                    ? 'bg-[#121417] dark:bg-[#F3EFEA] text-[#F3EFEA] dark:text-[#121417] rounded-br-none'
                    : 'surface-concrete border editorial-hairline text-[#121417] dark:text-[#F3EFEA] rounded-bl-none'
                }`}
              >
                <div className="font-sans text-[13px] whitespace-pre-wrap leading-relaxed break-words">
                  {msg.content}
                </div>

                <div
                  className={`flex items-center justify-between pt-2 border-t text-[10px] font-mono flex-wrap gap-2 ${
                    msg.role === 'user'
                      ? 'border-[#F3EFEA]/15 dark:border-[#121417]/15 text-[#F3EFEA]/75 dark:text-[#121417]/75'
                      : 'editorial-hairline text-[#585B60] dark:text-[#989690]'
                  }`}
                >
                  <div className="flex items-center gap-2 flex-wrap tabular-nums">
                    <span>{msg.timestamp}</span>
                    {msg.modelUsed && (
                      <span
                        className={
                          msg.role === 'user'
                            ? 'font-medium'
                            : 'text-[#121417] dark:text-[#F3EFEA] font-semibold'
                        }
                      >
                        &middot; {msg.modelUsed}
                      </span>
                    )}
                    {msg.latencyMs !== undefined && <span>&middot; {msg.latencyMs}ms</span>}
                    {msg.tokens?.total !== undefined && <span>&middot; {msg.tokens.total} tok</span>}
                  </div>

                  {msg.role === 'assistant' && (
                    <button
                      onClick={() => handleCopy(msg.id, msg.content)}
                      className="text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      <span
                        key={copiedId === msg.id ? 'ok' : 'cp'}
                        className="icon-crossfade inline-flex"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3 h-3 text-[#E84D1C] dark:text-[#FF5C28]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </span>
                      <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}
                </div>
              </div>

              {msg.role === 'user' && (
                <div className="w-8 h-8 rounded-lg surface-concrete border editorial-hairline text-[#121417] dark:text-[#F3EFEA] flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                </div>
              )}
            </div>
          ))}

          {isLoading && (
            <div className="flex gap-2.5 items-center text-[12px] text-[#585B60] dark:text-[#989690] font-mono">
              <div className="w-8 h-8 rounded-lg bg-[#121417] dark:bg-[#F3EFEA] text-[#E84D1C] dark:text-[#FF5C28] flex items-center justify-center shrink-0">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              </div>
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl surface-concrete border editorial-hairline">
                <span>Generating response...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Suggested Inquiries & Compact Input Dock */}
        <div className="surface-concrete rounded-[18px] border editorial-hairline p-4 space-y-2.5">
          <div className="flex items-center gap-x-4 gap-y-1.5 flex-wrap pb-2 border-b editorial-hairline">
            <span className="typo-label shrink-0">Quick:</span>
            {SUGGESTED_QUERIES.map((q, idx) => (
              <button
                key={idx}
                onClick={() => handleSend(q)}
                disabled={isLoading}
                className="tag-transparent text-left text-[11px] font-mono underline underline-offset-4 text-[#585B60] dark:text-[#989690] hover:text-[#E84D1C] dark:hover:text-[#FF5C28] transition-colors cursor-pointer disabled:opacity-50 tactile-press"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5 flex-col sm:flex-row glisse-shell">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              rows={2}
              placeholder="Ask about prompt splitting, routing thresholds, or zero-egress compliance..."
              className="w-full sm:flex-1 panel-input rounded-xl p-2.5 text-[13px] font-sans focus:outline-none focus:border-[#E84D1C] dark:focus:border-[#FF5C28] resize-none leading-snug"
            />

            <GlisseButton
              variant="filled"
              size="md"
              tint="#E84D1C"
              onClick={() => handleSend()}
              disabled={isLoading || !input.trim()}
              loading={isLoading}
              className="w-full sm:w-auto !px-5 !py-2.5 !min-h-[40px] !h-auto !text-[12px] !font-semibold !text-white cursor-pointer shrink-0 tactile-press"
            >
              <span className="flex items-center justify-center gap-1.5">
                {!isLoading && <Send className="w-3.5 h-3.5" />}
                <span>Send</span>
              </span>
            </GlisseButton>
          </div>
        </div>
      </div>
    </div>
  );
};

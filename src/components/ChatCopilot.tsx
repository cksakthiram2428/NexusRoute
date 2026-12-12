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
import { TopPanelBar, BottomNextStep } from './PanelNavigation';
import { LayeredRevealCurtain } from './LayeredRevealCurtain';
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
    content: `Hello! I am your **NexusRoute Architecture Copilot** running with high-speed LPU inference.

I can assist you with:
1. **Decomposing compound multi-part prompts** across Edge, Flash, and Flagship tiers.
2. **Calibrating complexity thresholds** to maximize dollar savings while retaining quality parity.
3. **Designing zero-data egress routing rules** for sensitive financial or medical PII.

How can I help optimize your LLM pipeline today?`,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    modelUsed: 'Llama 3.1 8B (Groq LPUs / Fast Inference)',
  },
];

const SUGGESTED_QUERIES = [
  'How to split a 3-part invoice processing prompt across Local and Pro tiers?',
  'What is the threshold score where Gemini Flash outperforms local Llama 3.2?',
  'Explain how to measure Pareto quality parity within 1.3% variance on GSM8K.',
  'Analyze the token cost difference of running 100,000 daily extractions on Edge vs Cloud.',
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
        overline="08 / Groq LPU Architecture Copilot"
        title="NexusRoute Architecture Copilot"
        description="Sign in with your Google account to consult the high-speed LPU copilot on prompt decomposition, cost threshold calibration, and zero-egress architecture."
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
    <div className="w-full space-y-8">
      {onNavigate && <TopPanelBar currentTab="chat" onNavigate={onNavigate} />}

      <LayeredRevealCurtain className="space-y-8">
        {/* Editorial Header */}
        <div
          data-curtain-item
          className="pb-6 border-b editorial-hairline flex flex-col md:flex-row md:items-end justify-between gap-6"
        >
          <div className="space-y-2.5 max-w-2xl">
            <div className="typo-overline">08 / Groq LPU Architecture Copilot</div>
            <h1 className="typo-h1">NexusRoute Architecture Copilot</h1>
            <p className="typo-lead">
              Expert interactive guidance on prompt decomposition, complexity calibration, and zero-egress enterprise compliance.
            </p>
          </div>

          <button
            type="button"
            onClick={handleClear}
            className="tag-transparent flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-[13px] font-mono underline underline-offset-4 text-[#585B60] dark:text-[#989690] hover:text-[#E84D1C] dark:hover:text-[#FF5C28] cursor-pointer transition-colors self-start md:self-auto tactile-press"
            title="Reset conversation"
          >
            <Trash2 className="w-4 h-4" />
            <span>Reset Thread</span>
          </button>
        </div>

        {/* Unboxed 3-Step Process Strip */}
        <div
          data-curtain-item
          className="grid grid-cols-1 sm:grid-cols-3 border-b editorial-hairline divide-y sm:divide-y-0 sm:divide-x editorial-hairline pb-5 font-mono"
        >
          <div className="py-2 sm:pr-6 flex items-baseline gap-3">
            <span className="text-xl font-display font-bold text-[#121417] dark:text-[#F3EFEA]">
              01 /
            </span>
            <div>
              <div className="text-base text-[#121417] dark:text-[#F3EFEA] font-bold font-display">
                Analyze Intent
              </div>
              <div className="text-xs text-[#585B60] dark:text-[#989690]">Extracts token signals</div>
            </div>
          </div>

          <div className="py-2 sm:px-6 flex items-baseline gap-3">
            <span className="text-xl font-display font-bold text-[#121417] dark:text-[#F3EFEA]">
              02 /
            </span>
            <div>
              <div className="text-base text-[#121417] dark:text-[#F3EFEA] font-bold font-display">
                Score Complexity
              </div>
              <div className="text-xs text-[#585B60] dark:text-[#989690]">0–100 heuristic index</div>
            </div>
          </div>

          <div className="py-2 sm:pl-6 flex items-baseline gap-3">
            <span className="text-xl font-display font-bold text-[#E84D1C] dark:text-[#FF5C28]">
              03 /
            </span>
            <div>
              <div className="text-base text-[#121417] dark:text-[#F3EFEA] font-bold font-display">
                Dispatch Tier
              </div>
              <div className="text-xs text-[#E84D1C] dark:text-[#FF5C28] font-semibold">
                ~68% cost reduction
              </div>
            </div>
          </div>
        </div>
      </LayeredRevealCurtain>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-[#E84D1C]/10 border border-[#E84D1C]/35 text-[13px] text-[#E84D1C] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Chat Canvas — Unboxed Hairline Stream + Concrete Input Dock */}
      <div className="space-y-6">
        <div className="space-y-5 max-h-[520px] overflow-y-auto pr-2">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3.5 leading-relaxed follow-through ${
                msg.role === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              {msg.role === 'assistant' && (
                <div className="w-9 h-9 rounded-xl bg-[#121417] dark:bg-[#F3EFEA] text-[#E84D1C] dark:text-[#FF5C28] flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div
                className={`max-w-2xl rounded-2xl p-5 space-y-2.5 ${
                  msg.role === 'user'
                    ? 'bg-[#121417] dark:bg-[#F3EFEA] text-[#F3EFEA] dark:text-[#121417] rounded-br-none'
                    : 'surface-concrete border editorial-hairline text-[#121417] dark:text-[#F3EFEA] rounded-bl-none'
                }`}
              >
                <div className="font-sans text-sm whitespace-pre-wrap leading-relaxed break-words">
                  {msg.content}
                </div>

                <div
                  className={`flex items-center justify-between pt-2.5 border-t text-[11px] font-mono flex-wrap gap-2 ${
                    msg.role === 'user'
                      ? 'border-[#F3EFEA]/15 dark:border-[#121417]/15 text-[#F3EFEA]/75 dark:text-[#121417]/75'
                      : 'editorial-hairline text-[#585B60] dark:text-[#989690]'
                  }`}
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span>{msg.timestamp}</span>
                    {msg.modelUsed && (
                      <span
                        className={
                          msg.role === 'user'
                            ? 'font-medium'
                            : 'text-[#121417] dark:text-[#F3EFEA] font-semibold'
                        }
                      >
                        · {msg.modelUsed}
                      </span>
                    )}
                    {msg.latencyMs && <span>· {msg.latencyMs}ms</span>}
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
                          <Check className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}
                </div>
              </div>

              {msg.role === 'user' && (
                <div className="w-9 h-9 rounded-xl surface-concrete border editorial-hairline text-[#121417] dark:text-[#F3EFEA] flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-4 h-4 text-[#E84D1C] dark:text-[#FF5C28]" />
                </div>
              )}
            </div>
          ))}

          {isLoading && (
            <div className="flex gap-3.5 items-center text-[13px] text-[#585B60] dark:text-[#989690] font-mono">
              <div className="w-9 h-9 rounded-xl bg-[#121417] dark:bg-[#F3EFEA] text-[#E84D1C] dark:text-[#FF5C28] flex items-center justify-center shrink-0">
                <Loader2 className="w-4 h-4 animate-spin" />
              </div>
              <div className="flex items-center gap-2 px-4 py-3 rounded-2xl surface-concrete border editorial-hairline">
                <span>Copilot is formulating routing architecture via Groq LPUs...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Suggested Inquiries & Concrete Input Dock */}
        <div className="surface-concrete rounded-[28px] border editorial-hairline p-5 sm:p-6 space-y-4">
          <div className="typo-label">Suggested Inquiries</div>
          <div className="flex items-center gap-x-6 gap-y-2.5 flex-wrap pb-2 border-b editorial-hairline">
            {SUGGESTED_QUERIES.map((q, idx) => (
              <button
                key={idx}
                onClick={() => handleSend(q)}
                disabled={isLoading}
                className="tag-transparent text-left text-xs font-mono underline underline-offset-4 text-[#585B60] dark:text-[#989690] hover:text-[#E84D1C] dark:hover:text-[#FF5C28] transition-colors cursor-pointer disabled:opacity-50 tactile-press"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 pt-1 flex-col sm:flex-row glisse-shell">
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
              placeholder="Ask how to optimize your prompt pipeline, configure cost thresholds, or architect sub-task decomposition..."
              className="w-full sm:flex-1 panel-input rounded-2xl p-3.5 text-sm font-sans focus:outline-none focus:border-[#E84D1C] dark:focus:border-[#FF5C28] resize-none leading-relaxed"
            />

            <GlisseButton
              variant="filled"
              size="md"
              tint="#E84D1C"
              onClick={() => handleSend()}
              disabled={isLoading || !input.trim()}
              loading={isLoading}
              className="w-full sm:w-auto !px-6 !py-3.5 !min-h-[46px] !h-auto !text-[13px] !font-semibold !text-white cursor-pointer shrink-0 tactile-press"
            >
              <span className="flex items-center justify-center gap-1.5">
                {!isLoading && <Send className="w-4 h-4" />}
                <span>Send</span>
              </span>
            </GlisseButton>
          </div>
        </div>
      </div>

      {onNavigate && <BottomNextStep currentTab="chat" onNavigate={onNavigate} />}
    </div>
  );
};

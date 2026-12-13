import React, { useState, useEffect, useCallback, useRef } from 'react';
import { EpixPage } from '../components/EpixPage';
import { epixSupport } from '../lib/api';
import { Send, MessageCircle, ShieldCheck, Zap, Bug, CreditCard } from 'lucide-react';

type SupportMessage = {
  id: string;
  content: string;
  sender_role: string;
  created_at: string;
  is_read: boolean;
  category: string;
};

const QUICK_REPLIES = [
  { label: 'Billing question', icon: <CreditCard className="w-3.5 h-3.5" />, text: 'I have a question about my billing.' },
  { label: 'Feature request', icon: <Zap className="w-3.5 h-3.5" />, text: 'I would like to request a feature:' },
  { label: 'Bug report', icon: <Bug className="w-3.5 h-3.5" />, text: 'I encountered a bug:' },
  { label: 'General help', icon: <ShieldCheck className="w-3.5 h-3.5" />, text: 'I need help with ' },
];

const SupportPage: React.FC = () => {
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async (markRead = false) => {
    try {
      const [m, s] = await Promise.all([epixSupport.messages(), epixSupport.settings()]);
      setMessages(m.messages || []);
      setSettings(s.settings || {});
      if (markRead) epixSupport.markRead().catch(() => {});
    } catch { /* empty */ }
    setLoading(false);
  }, []);

  useEffect(() => {
    load(true);
    // Poll for new replies every 15s
    const t = setInterval(() => load(false), 15000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const send = async (content: string) => {
    const text = content.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await epixSupport.send(text);
      setDraft('');
      load(false);
    } catch { /* empty */ }
    setSending(false);
  };

  const whatsappNumber = settings.platform_whatsapp_number?.replace(/[^\d]/g, '');

  return (
    <EpixPage
      title="Support"
      subtitle="Chat directly with the Epix Visuals team"
      actions={
        <span className="flex items-center gap-1.5 rounded-lg bg-green-100 dark:bg-green-900/30 px-3 py-1.5 text-xs font-semibold text-green-700 dark:text-green-400">
          <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
          Team online
        </span>
      }
    >
      <div className="flex h-[calc(100vh-260px)] min-h-[420px] flex-col rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900">
        {/* Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {loading ? (
            <div className="text-center py-16 text-neutral-400">Loading conversation...</div>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent-dark/10 text-accent-dark">
                <MessageCircle className="w-6 h-6" />
              </span>
              <p className="mt-3 text-sm font-medium text-neutral-600 dark:text-neutral-300">
                Start a conversation with the Epix team
              </p>
              <p className="mt-1 text-xs text-neutral-400">
                Questions about billing, features or bugs — we're here to help
              </p>
            </div>
          ) : (
            messages.map((m) => {
              const mine = m.sender_role === 'photographer';
              return (
                <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 ${
                    mine
                      ? 'bg-accent-dark text-white rounded-br-md'
                      : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 rounded-bl-md'
                  }`}>
                    {!mine && (
                      <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-accent-dark">
                        Epix Support
                      </p>
                    )}
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{m.content}</p>
                    <p className={`mt-1 text-right text-[10px] ${mine ? 'text-white/70' : 'text-neutral-400'}`}>
                      {new Date(m.created_at).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Quick replies */}
        <div className="flex flex-wrap gap-1.5 border-t border-neutral-100 px-4 py-2 dark:border-neutral-800">
          {QUICK_REPLIES.map((q) => (
            <button
              key={q.label}
              onClick={() => setDraft(q.text)}
              className="flex items-center gap-1 rounded-full border border-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-600 transition-colors hover:border-accent-dark hover:text-accent-dark dark:border-neutral-700 dark:text-neutral-400"
            >
              {q.icon} {q.label}
            </button>
          ))}
          {whatsappNumber && (
            <a
              href={`https://wa.me/${whatsappNumber}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 rounded-full border border-green-300 px-2.5 py-1 text-[11px] font-semibold text-green-600 hover:bg-green-50 dark:border-green-800 dark:text-green-400 dark:hover:bg-green-900/20"
            >
              <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
            </a>
          )}
        </div>

        {/* Composer */}
        <div className="flex gap-2 border-t border-neutral-100 p-3 dark:border-neutral-800">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(draft); } }}
            placeholder="Type your message..."
            className="flex-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-accent-dark"
          />
          <button
            onClick={() => send(draft)}
            disabled={sending || !draft.trim()}
            className="flex items-center gap-1.5 rounded-lg bg-accent-dark px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Send className="w-4 h-4" /> Send
          </button>
        </div>
      </div>
    </EpixPage>
  );
};

export default SupportPage;

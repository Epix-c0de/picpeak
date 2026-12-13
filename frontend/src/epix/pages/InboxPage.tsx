import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { EpixPage } from '../components/EpixPage';
import { epixInbox } from '../lib/api';
import { Search, Send, MessageSquare, ArrowLeft } from 'lucide-react';

type Conversation = {
  id: string;
  name: string;
  phone: string | null;
};

type Message = {
  id: string;
  content: string;
  sender_role: string;
  is_read: boolean;
  created_at: string;
};

const InboxPage: React.FC = () => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const res = await epixInbox.conversations();
      setConversations(res.conversations || []);
    } catch { /* empty */ }
    setLoadingList(false);
  }, []);

  useEffect(() => { loadConversations(); }, [loadConversations]);

  const loadThread = useCallback(async (clientId: string) => {
    try {
      const res = await epixInbox.messages(clientId);
      setMessages(res.messages || []);
      epixInbox.markRead(clientId).catch(() => {});
    } catch { /* empty */ }
    setLoadingThread(false);
  }, []);

  // Load thread + poll while a conversation is open
  useEffect(() => {
    if (!activeId) return;
    setLoadingThread(true);
    setMessages([]);
    loadThread(activeId);
    pollRef.current = setInterval(() => loadThread(activeId), 12000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [activeId, loadThread]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const send = async () => {
    const text = draft.trim();
    if (!text || !activeId || sending) return;
    setSending(true);
    try {
      await epixInbox.send({ client_id: activeId, content: text });
      setDraft('');
      loadThread(activeId);
      loadConversations();
    } catch { /* empty */ }
    setSending(false);
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return conversations.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone?.includes(search)
    );
  }, [conversations, search]);

  const active = conversations.find((c) => c.id === activeId);

  return (
    <EpixPage title="Inbox" subtitle="Messages from your clients">
      <div className="flex h-[calc(100vh-240px)] min-h-[460px] overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900">
        {/* Conversation list */}
        <div className={`flex w-full flex-col border-r border-neutral-200 dark:border-neutral-700 sm:w-80 ${activeId ? 'hidden sm:flex' : 'flex'}`}>
          <div className="border-b border-neutral-100 p-3 dark:border-neutral-800">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search clients..."
                className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 py-2 pl-9 pr-3 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-accent-dark"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {loadingList ? (
              <div className="p-6 text-center text-sm text-neutral-400">Loading...</div>
            ) : filtered.length === 0 ? (
              <div className="p-6 text-center text-sm text-neutral-400">No clients found</div>
            ) : (
              filtered.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setActiveId(c.id)}
                  className={`flex w-full items-center gap-3 border-b border-neutral-100 px-4 py-3 text-left transition-colors dark:border-neutral-800 ${
                    activeId === c.id
                      ? 'bg-accent-dark/10'
                      : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                  }`}
                >
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-accent-dark/10 text-sm font-bold text-accent-dark">
                    {c.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      {c.name}
                    </span>
                    <span className="block truncate text-xs text-neutral-500 dark:text-neutral-400">
                      {c.phone || 'No phone'}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Thread view */}
        <div className={`flex w-full flex-col ${activeId ? 'flex' : 'hidden sm:flex'}`}>
          {!activeId ? (
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent-dark/10 text-accent-dark">
                <MessageSquare className="w-6 h-6" />
              </span>
              <p className="mt-3 text-sm font-medium text-neutral-600 dark:text-neutral-300">
                Select a conversation
              </p>
              <p className="mt-1 text-xs text-neutral-400">Choose a client from the list to start messaging</p>
            </div>
          ) : (
            <>
              {/* Thread header */}
              <div className="flex items-center gap-3 border-b border-neutral-100 px-4 py-3 dark:border-neutral-800">
                <button
                  onClick={() => setActiveId(null)}
                  className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 sm:hidden"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-dark/10 text-sm font-bold text-accent-dark">
                  {active?.name.charAt(0).toUpperCase()}
                </span>
                <div>
                  <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{active?.name}</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">{active?.phone || 'No phone'}</p>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {loadingThread ? (
                  <div className="text-center py-16 text-neutral-400">Loading messages...</div>
                ) : messages.length === 0 ? (
                  <div className="text-center py-16">
                    <p className="text-sm text-neutral-500 dark:text-neutral-400">No messages yet</p>
                    <p className="mt-1 text-xs text-neutral-400">Send the first message to {active?.name}</p>
                  </div>
                ) : (
                  messages.map((m) => {
                    const mine = m.sender_role === 'admin';
                    return (
                      <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[75%] rounded-2xl px-3.5 py-2 ${
                          mine
                            ? 'bg-accent-dark text-white rounded-br-md'
                            : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 rounded-bl-md'
                        }`}>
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

              {/* Composer */}
              <div className="flex gap-2 border-t border-neutral-100 p-3 dark:border-neutral-800">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } }}
                  placeholder={`Message ${active?.name || ''}...`}
                  className="flex-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                />
                <button
                  onClick={send}
                  disabled={sending || !draft.trim()}
                  className="flex items-center gap-1.5 rounded-lg bg-accent-dark px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  <Send className="w-4 h-4" /> Send
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </EpixPage>
  );
};

export default InboxPage;

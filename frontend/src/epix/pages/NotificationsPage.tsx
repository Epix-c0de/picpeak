import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { EpixPage, EpixStatCard } from '../components/EpixPage';
import { epixNotifications, epixClients } from '../lib/api';
import { BellRing, Send, CheckSquare, Square, Users, History, Search } from 'lucide-react';

type Client = { id: string; name: string; phone: string | null };

type Notification = {
  id: string;
  title: string;
  message: string;
  type: string | null;
  created_at: string;
};

type Tab = 'compose' | 'history';

const NotificationsPage: React.FC = () => {
  const [clients, setClients] = useState<Client[]>([]);
  const [history, setHistory] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<Tab>('compose');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [c, n] = await Promise.all([epixClients.list(), epixNotifications.list()]);
      setClients(c.clients || []);
      setHistory(n.notifications || []);
    } catch { /* empty */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return clients.filter((c) => c.name.toLowerCase().includes(q) || c.phone?.includes(search));
  }, [clients, search]);

  const allSelected = filtered.length > 0 && filtered.every((c) => selected.has(c.id));

  const toggleAll = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allSelected) filtered.forEach((c) => next.delete(c.id));
      else filtered.forEach((c) => next.add(c.id));
      return next;
    });
  };

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const send = async () => {
    if (!title.trim() || !message.trim() || selected.size === 0) {
      setNotice({ kind: 'err', text: 'Title, message and at least one client are required.' });
      return;
    }
    setSending(true);
    setNotice(null);
    try {
      const res = await epixNotifications.broadcast({
        title: title.trim(),
        message: message.trim(),
        clientIds: [...selected],
      });
      setNotice({ kind: 'ok', text: `Notification sent to ${res.sent} client${res.sent === 1 ? '' : 's'}.` });
      setTitle(''); setMessage(''); setSelected(new Set());
      load();
    } catch (e: any) {
      setNotice({ kind: 'err', text: e?.response?.data?.error || 'Failed to send notification.' });
    }
    setSending(false);
  };

  const inputCls = 'w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-accent-dark';

  return (
    <EpixPage title="Notifications" subtitle="Send in-app notifications to your clients">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <EpixStatCard label="Total Clients" value={clients.length} icon={<Users className="w-4 h-4" />} accent />
        <EpixStatCard label="Selected" value={selected.size} icon={<CheckSquare className="w-4 h-4" />} />
        <EpixStatCard label="Sent (recent)" value={history.length} icon={<History className="w-4 h-4" />} />
      </div>

      {/* Tabs */}
      <div className="flex gap-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 p-1 w-fit">
        {([
          { key: 'compose', label: 'Compose', icon: <BellRing className="w-4 h-4" /> },
          { key: 'history', label: 'History', icon: <History className="w-4 h-4" /> },
        ] as const).map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex items-center gap-1.5 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              tab === t.key
                ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm'
                : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {notice && (
        <p className={`rounded-lg px-4 py-3 text-sm ${
          notice.kind === 'ok'
            ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400'
            : 'bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400'
        }`}>
          {notice.text}
        </p>
      )}

      {loading ? (
        <div className="text-center py-16 text-neutral-400">Loading...</div>
      ) : tab === 'compose' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Compose form */}
          <div className="space-y-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-5">
            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-400">Title</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Gallery ready for download!" className={inputCls} maxLength={120} />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-400">Message</label>
              <textarea value={message} onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your notification..." rows={5} className={inputCls} maxLength={500} />
              <p className="mt-1 text-right text-[11px] text-neutral-400">{message.length}/500</p>
            </div>
            <button
              onClick={send}
              disabled={sending || !title.trim() || !message.trim() || selected.size === 0}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent-dark px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {sending ? 'Sending...' : `Send to ${selected.size} client${selected.size === 1 ? '' : 's'}`}
            </button>
            <p className="text-center text-[11px] text-neutral-400">
              Notifications are delivered in-app. SMS broadcast unlocks when the SMS function hardening ships.
            </p>
          </div>

          {/* Client selection */}
          <div className="flex flex-col rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900">
            <div className="border-b border-neutral-100 p-3 dark:border-neutral-800">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input value={search} onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search clients..."
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 py-2 pl-9 pr-3 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-accent-dark" />
              </div>
              <button
                onClick={toggleAll}
                className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-accent-dark hover:underline"
              >
                {allSelected ? <Square className="w-3.5 h-3.5" /> : <CheckSquare className="w-3.5 h-3.5" />}
                {allSelected ? 'Deselect all' : `Select all (${filtered.length})`}
              </button>
            </div>
            <div className="max-h-[360px] flex-1 overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="p-6 text-center text-sm text-neutral-400">No clients found</div>
              ) : (
                filtered.map((c) => (
                  <label
                    key={c.id}
                    className="flex cursor-pointer items-center gap-3 border-b border-neutral-100 px-4 py-2.5 last:border-0 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-800/60"
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(c.id)}
                      onChange={() => toggle(c.id)}
                      className="h-4 w-4 accent-[var(--accent-dark,#1a1a1a)]"
                    />
                    <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-accent-dark/10 text-xs font-bold text-accent-dark">
                      {c.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">{c.name}</span>
                      <span className="block truncate text-xs text-neutral-500 dark:text-neutral-400">{c.phone || 'No phone'}</span>
                    </span>
                  </label>
                ))
              )}
            </div>
          </div>
        </div>
      ) : history.length === 0 ? (
        <div className="text-center py-16 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600">
          <p className="text-neutral-500 dark:text-neutral-400 text-lg">No notifications sent yet</p>
          <p className="text-neutral-400 text-sm mt-1">Your recent broadcasts will appear here</p>
        </div>
      ) : (
        <div className="space-y-2">
          {history.map((n) => (
            <div key={n.id} className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{n.title}</p>
                  <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">{n.message}</p>
                </div>
                <div className="flex-shrink-0 text-right">
                  <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                    {n.type || 'broadcast'}
                  </span>
                  <p className="mt-1.5 text-xs text-neutral-400">
                    {new Date(n.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </EpixPage>
  );
};

export default NotificationsPage;

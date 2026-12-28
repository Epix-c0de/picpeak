import React, { useState, useEffect, useCallback } from 'react';
import { EpixPage, EpixStatCard } from '../components/EpixPage';
import { epixSocial } from '../lib/api';
import { Instagram, Facebook, Share2, Link2, CheckCircle2, XCircle, History } from 'lucide-react';

type Connection = {
  id: string;
  platform: string;
  profile_name: string | null;
  profile_url: string | null;
  is_active: boolean;
  created_at: string;
};

type Share = {
  id: string;
  platform: string;
  status: string | null;
  content_type: string | null;
  created_at: string;
};

type Tab = 'connections' | 'history';

const PLATFORMS = [
  { key: 'instagram', label: 'Instagram', icon: Instagram, color: 'text-pink-600', bg: 'bg-pink-50 dark:bg-pink-900/20' },
  { key: 'facebook', label: 'Facebook', icon: Facebook, color: 'text-blue-600', bg: 'bg-blue-50 dark:bg-blue-900/20' },
  { key: 'tiktok', label: 'TikTok', icon: Share2, color: 'text-neutral-900 dark:text-neutral-100', bg: 'bg-neutral-100 dark:bg-neutral-800' },
] as const;

const SocialPage: React.FC = () => {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [shares, setShares] = useState<Share[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('connections');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const [c, s] = await Promise.all([epixSocial.connections(), epixSocial.shares()]);
      setConnections(c.connections || []);
      setShares(s.shares || []);
    } catch { /* empty */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleConnect = async (platform: string) => {
    setNotice('');
    try {
      const { url } = await epixSocial.connect(platform);
      if (!url) throw new Error('No authorisation URL was returned.');
      // The callback posts back into this window once the provider finishes.
      window.open(url, 'picpeak-social-oauth', 'width=560,height=720,noopener=no');
      setNotice('Finish the sign-in in the popup window — this page refreshes when it returns.');
    } catch (e: any) {
      setNotice(e?.response?.data?.error || 'Connection is temporarily unavailable.');
    }
  };

  const handleDisconnect = async (platform: string) => {
    setNotice('');
    try {
      await epixSocial.disconnect(platform);
      await load();
      setNotice('Disconnected.');
    } catch (e: any) {
      setNotice(e?.response?.data?.error || 'Failed to disconnect.');
    }
  };

  // social-callback runs in the popup and posts its result back here.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.type !== 'social-callback') return;
      setNotice(
        data.status === 'success'
          ? `${data.platform} connected.`
          : data.message || 'The connection was cancelled.',
      );
      load();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [load]);

  const isConnected = (platform: string) =>
    connections.some((c) => c.platform === platform && c.is_active);

  const connectedCount = PLATFORMS.filter((p) => isConnected(p.key)).length;

  return (
    <EpixPage title="Social Media" subtitle="Connect your social accounts to share content across platforms">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <EpixStatCard label="Connected Platforms" value={`${connectedCount} / ${PLATFORMS.length}`} icon={<Link2 className="w-4 h-4" />} accent />
        <EpixStatCard label="Total Shares" value={shares.length} icon={<Share2 className="w-4 h-4" />} />
        <EpixStatCard
          label="Successful Shares"
          value={shares.filter((s) => s.status === 'success' || s.status === 'posted').length}
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
      </div>

      {notice && (
        <p className="rounded-lg bg-amber-50 dark:bg-amber-900/20 px-4 py-3 text-sm text-amber-700 dark:text-amber-400">
          {notice}
        </p>
      )}

      {/* Tabs */}
      <div className="flex gap-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 p-1 w-fit">
        {([
          { key: 'connections', label: 'Connections', icon: <Link2 className="w-4 h-4" /> },
          { key: 'history', label: 'Share History', icon: <History className="w-4 h-4" /> },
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

      {loading ? (
        <div className="text-center py-16 text-neutral-400">Loading...</div>
      ) : tab === 'connections' ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {PLATFORMS.map((p) => {
            const connected = isConnected(p.key);
            const conn = connections.find((c) => c.platform === p.key && c.is_active);
            const Icon = p.icon;
            return (
              <div
                key={p.key}
                className={`rounded-lg border p-5 ${
                  connected
                    ? 'border-green-300 dark:border-green-800 bg-green-50/50 dark:bg-green-900/10'
                    : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${p.bg}`}>
                    <Icon className={`w-5 h-5 ${p.color}`} />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{p.label}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {connected ? conn?.profile_name || 'Connected' : 'Not connected'}
                    </p>
                  </div>
                  {connected && <CheckCircle2 className="ml-auto w-5 h-5 text-green-500" />}
                </div>

                <div className="mt-4">
                  {connected ? (
                    <div className="space-y-2">
                      {conn?.profile_url && (
                        <a href={conn.profile_url} target="_blank" rel="noreferrer"
                          className="block truncate text-xs text-accent-dark hover:underline">
                          {conn.profile_url}
                        </a>
                      )}
                      <button
                        onClick={() => handleDisconnect(p.key)}
                        className="w-full rounded-lg border border-red-200 dark:border-red-900 px-3 py-2 text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
                      >
                        Disconnect
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => handleConnect(p.key)}
                      className="w-full rounded-lg bg-accent-dark px-3 py-2 text-sm font-semibold text-white hover:opacity-90"
                    >
                      Connect {p.label}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : shares.length === 0 ? (
        <div className="text-center py-16 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600">
          <XCircle className="mx-auto mb-2 w-6 h-6 text-neutral-400" />
          <p className="text-neutral-500 dark:text-neutral-400 text-lg">No shares yet</p>
          <p className="text-neutral-400 text-sm mt-1">Content you share to social platforms will appear here</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-700">
                {['Platform', 'Content', 'Status', 'Date'].map((h) => (
                  <th key={h} className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shares.map((s) => (
                <tr key={s.id} className="border-b border-neutral-100 last:border-0 dark:border-neutral-800">
                  <td className="px-4 py-3 text-sm font-medium capitalize text-neutral-900 dark:text-neutral-100">{s.platform}</td>
                  <td className="px-4 py-3 text-sm text-neutral-500 dark:text-neutral-400">{s.content_type || '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      s.status === 'success' || s.status === 'posted'
                        ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                        : s.status === 'failed'
                          ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                    }`}>
                      {s.status || 'pending'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-400">
                    {new Date(s.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </EpixPage>
  );
};

export default SocialPage;

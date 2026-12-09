import React, { useState, useEffect, useCallback } from 'react';
import { EpixPage } from '../components/EpixPage';
import { epixClients } from '../lib/api';
import { Search, Plus, Trash2, X, ChevronLeft, Images, Upload } from 'lucide-react';

type Client = {
  id: string;
  user_id: string | null;
  name: string;
  phone: string;
  email: string;
  total_paid: number;
  gallery_count: number;
  created_at: string;
};

type Gallery = {
  id: string;
  name: string;
  access_code: string;
  is_paid: boolean;
  is_locked: boolean;
  price: number;
  shoot_type: string;
  created_at: string;
};

const ClientsPage: React.FC = () => {
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [newClient, setNewClient] = useState({ name: '', phone: '' });
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadClients = useCallback(async () => {
    try {
      const res = await epixClients.list();
      setClients(res.clients || []);
    } catch { /* empty */ }
    setLoading(false);
  }, []);

  useEffect(() => { loadClients(); }, [loadClients]);

  const handleDelete = async (clientId: string, clientName: string) => {
    if (!confirm(`Delete client "${clientName}"? This will also remove all their galleries and photos.`)) return;
    setDeletingId(clientId);
    try {
      await epixClients.remove(clientId);
      setClients(prev => prev.filter(c => c.id !== clientId));
      if (selectedClient?.id === clientId) setSelectedClient(null);
    } catch (err: unknown) {
      alert('Failed to delete client: ' + (err instanceof Error ? err.message : 'Unknown error'));
    } finally { setDeletingId(null); }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClient.phone.trim()) { setCreateError('Phone number is required.'); return; }
    setCreateError(''); setCreating(true);
    try {
      await epixClients.create(newClient);
      setShowCreateModal(false);
      setNewClient({ name: '', phone: '' });
      await loadClients();
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create client');
    } finally { setCreating(false); }
  };

  const filtered = clients.filter(c =>
    !search ||
    c.name?.toLowerCase().includes(search.toLowerCase()) ||
    c.phone?.includes(search) ||
    c.email?.toLowerCase().includes(search.toLowerCase())
  );

  // ── Client detail view ──────────────────────────────────────
  if (selectedClient) {
    return (
      <ClientDetail
        client={selectedClient}
        onBack={() => { setSelectedClient(null); loadClients(); }}
        onDelete={handleDelete}
      />
    );
  }

  // ── List view ───────────────────────────────────────────────
  return (
    <EpixPage
      title="Clients"
      subtitle={`${clients.length} total`}
      actions={
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-accent-dark text-white hover:opacity-90"
        >
          <Plus className="w-4 h-4" /> Add Client
        </button>
      }
    >
      {/* Search */}
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
        <input
          type="text"
          placeholder="Search by name, phone, or email..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-accent-dark"
        />
      </div>

      {/* Client grid */}
      {loading ? (
        <div className="text-center py-16 text-neutral-400">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600">
          <p className="text-neutral-500 dark:text-neutral-400 mb-2">No clients found.</p>
          <button
            onClick={() => setShowCreateModal(true)}
            className="text-accent-dark hover:underline text-sm font-medium"
          >
            Add your first client
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map(c => (
            <div
              key={c.id}
              onClick={() => setSelectedClient(c)}
              className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 cursor-pointer hover:border-accent-dark/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-accent-dark/10 border border-accent-dark/20 flex items-center justify-center font-bold text-accent-dark flex-shrink-0">
                  {c.name?.charAt(0).toUpperCase() || '?'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <p className="font-semibold text-neutral-900 dark:text-neutral-100 truncate text-sm">{c.name}</p>
                    {!c.user_id && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400 flex-shrink-0">
                        📵 No account
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">{c.phone || '—'}</p>
                </div>
                <button
                  onClick={e => { e.stopPropagation(); handleDelete(c.id, c.name); }}
                  disabled={deletingId === c.id}
                  className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-900/20 text-neutral-400 hover:text-red-500 flex-shrink-0"
                  title="Delete client"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="flex gap-4 mt-3 pt-3 border-t border-neutral-100 dark:border-neutral-800">
                <div>
                  <p className="font-bold text-neutral-900 dark:text-neutral-100 text-sm">{c.gallery_count}</p>
                  <p className="text-[10px] text-neutral-400">Galleries</p>
                </div>
                <div>
                  <p className="font-bold text-accent-dark text-sm">
                    {c.total_paid > 0 ? `KES ${c.total_paid.toLocaleString()}` : '—'}
                  </p>
                  <p className="text-[10px] text-neutral-400">Total Paid</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowCreateModal(false)}>
          <div
            className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl p-6 w-full max-w-md"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">Add Client</h2>
              <button onClick={() => { setShowCreateModal(false); setCreateError(''); setNewClient({ name: '', phone: '' }); }} className="text-neutral-400 hover:text-neutral-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            {createError && (
              <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-3 text-sm text-red-600 dark:text-red-400 mb-4">
                {createError}
              </div>
            )}
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1">Phone Number *</label>
                <input
                  type="tel"
                  value={newClient.phone}
                  placeholder="0712345678"
                  required
                  autoFocus
                  onChange={e => setNewClient({ ...newClient, phone: e.target.value })}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                />
                <p className="text-[11px] text-neutral-400 mt-1">
                  When the client signs up with this number they'll be automatically linked.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1">Name (optional)</label>
                <input
                  type="text"
                  value={newClient.name}
                  placeholder="Defaults to phone number"
                  onChange={e => setNewClient({ ...newClient, name: e.target.value })}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                />
              </div>
              <button
                type="submit"
                disabled={creating}
                className="w-full py-2.5 rounded-lg text-sm font-semibold bg-accent-dark text-white hover:opacity-90 disabled:opacity-50"
              >
                {creating ? 'Adding...' : 'Add Client'}
              </button>
            </form>
          </div>
        </div>
      )}
    </EpixPage>
  );
};

/* ═══════════════════════════════════════════════════════════
   CLIENT DETAIL (galleries view)
   ═══════════════════════════════════════════════════════════ */
const ClientDetail: React.FC<{
  client: Client;
  onBack: () => void;
  onDelete: (id: string, name: string) => void;
}> = ({ client, onBack, onDelete }) => {
  const [galleries, setGalleries] = useState<Gallery[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    epixClients.galleries(client.id)
      .then(res => setGalleries(res.galleries || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [client.id]);

  return (
    <EpixPage
      title={client.name}
      subtitle={client.phone || 'No phone'}
      actions={
        <div className="flex gap-2">
          <button
            onClick={onBack}
            className="flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700"
          >
            <ChevronLeft className="w-4 h-4" /> Back
          </button>
          <button
            onClick={() => onDelete(client.id, client.name)}
            className="flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-medium bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/50"
          >
            <Trash2 className="w-4 h-4" /> Delete
          </button>
        </div>
      }
    >
      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4">
          <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{galleries.length}</p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Galleries</p>
        </div>
        <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4">
          <p className="text-2xl font-bold text-accent-dark">
            {client.total_paid > 0 ? `KES ${client.total_paid.toLocaleString()}` : '—'}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Total Paid</p>
        </div>
        <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4">
          <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            {new Date(client.created_at).toLocaleDateString('en-KE', { month: 'short', year: 'numeric' })}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Client Since</p>
        </div>
      </div>

      {/* Galleries */}
      <div>
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-3">Galleries</h2>
        {loading ? (
          <div className="text-center py-8 text-neutral-400">Loading galleries...</div>
        ) : galleries.length === 0 ? (
          <div className="text-center py-12 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600">
            <Images className="w-8 h-8 mx-auto text-neutral-300 dark:text-neutral-600 mb-2" />
            <p className="text-neutral-500 dark:text-neutral-400 text-sm">No galleries yet</p>
          </div>
        ) : (
          <div className="space-y-2">
            {galleries.map(g => (
              <div
                key={g.id}
                className="flex items-center gap-3 p-4 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-medium text-neutral-900 dark:text-neutral-100 truncate">{g.name}</p>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      g.is_paid
                        ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                        : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                    }`}>
                      {g.is_paid ? 'Paid' : 'Unpaid'}
                    </span>
                    {g.is_locked && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                        🔒 Locked
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-1">
                    <span className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">{g.access_code}</span>
                    {g.shoot_type && <span className="text-xs text-neutral-400">· {g.shoot_type}</span>}
                  </div>
                </div>
                {g.price > 0 && (
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex-shrink-0">
                    KES {g.price.toLocaleString()}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </EpixPage>
  );
};

export default ClientsPage;

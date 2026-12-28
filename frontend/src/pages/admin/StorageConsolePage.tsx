import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, Bell, CheckCircle2, HardDrive, Layers, Loader2, Pencil,
  Plus, Receipt, RefreshCw, Save, Trash2, Users, X,
} from 'lucide-react';
import { epixStorage } from '../../epix/lib/api';
import { formatBytes } from '../../utils/formatBytes';

const MiB = 1024 * 1024;
const GiB = 1024 * MiB;

type Tier = {
  id: number;
  name: string;
  quota_bytes: number;
  price_cents: number;
  currency: string;
  is_active: boolean;
  sort_order: number;
};

type PhotographerRow = {
  photographer_id: number;
  username: string | null;
  email: string | null;
  role: string;
  is_active: boolean;
  tier_id: number | null;
  tier_name: string | null;
  quota_bytes: number;
  used_bytes: number;
  reserved_bytes: number;
  available_bytes: number;
  usage_percent: number;
  warning: 'none' | 'warning' | 'critical';
};

type AlertRow = {
  id: number;
  kind: string;
  message: string;
  photographer_id: number | null;
  order_id: string | null;
  created_at: string;
  photographer_email?: string | null;
};

type OrderRow = {
  id: string;
  photographer_id: number;
  photographer_email?: string | null;
  photographer_username?: string | null;
  from_tier_name?: string | null;
  to_tier_id: number;
  to_tier_name?: string | null;
  from_quota_bytes: number;
  quota_delta_bytes: number;
  amount_cents: number;
  currency: string;
  status: string;
  provider: string | null;
  provider_ref: string | null;
  last_error: string | null;
  created_at: string;
  expires_at: string | null;
};

type Overview = {
  ready: boolean;
  enforcement: boolean;
  pool: {
    capacity_bytes: number;
    allocated_bytes: number;
    used_bytes: number;
    reserved_bytes: number;
    held_bytes: number;
    free_bytes: number;
    available_bytes: number;
  } | null;
  tiers: Tier[];
  photographers: PhotographerRow[];
  alerts: AlertRow[];
  orders: OrderRow[];
};

type TierForm = {
  id: number | null;
  name: string;
  quota_value: string;
  quota_unit: 'MB' | 'GB';
  price: string;
  currency: string;
  is_active: boolean;
  sort_order: string;
};

const EMPTY_TIER: TierForm = {
  id: null, name: '', quota_value: '', quota_unit: 'GB', price: '0', currency: 'KES', is_active: true, sort_order: '',
};

type Tab = 'overview' | 'tiers' | 'photographers' | 'orders' | 'alerts';

function money(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'KES' }).format((Number(cents) || 0) / 100);
  } catch {
    return `${((Number(cents) || 0) / 100).toFixed(2)} ${currency || 'KES'}`;
  }
}

function apiError(error: unknown): string {
  const data = (error as { response?: { data?: { error?: string } } })?.response?.data;
  if (data?.error) return data.error;
  return (error as Error)?.message || 'Something went wrong';
}

const inputClass = 'w-full rounded-lg border border-line bg-panel px-3 py-2 text-sm text-heading focus:outline-none focus:ring-2 focus:ring-accent';
const primaryClass = 'inline-flex items-center gap-2 rounded-lg bg-accent-dark px-3 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50';
const secondaryClass = 'inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm text-body hover:bg-hover-soft disabled:opacity-50';

const badgeClass = (warning: string) => {
  if (warning === 'critical') return 'bg-danger-soft text-danger-text';
  if (warning === 'warning') return 'bg-warning-soft text-warning-text';
  return 'bg-subtle text-soft';
};

export const StorageConsolePage: React.FC = () => {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('overview');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [poolInput, setPoolInput] = useState('');
  const [poolTouched, setPoolTouched] = useState(false);
  const [tierForm, setTierForm] = useState<TierForm>(EMPTY_TIER);
  const [allocTier, setAllocTier] = useState<Record<number, string>>({});
  const [providerRefs, setProviderRefs] = useState<Record<string, string>>({});

  const overviewQuery = useQuery<Overview>({
    queryKey: ['storage-admin-overview'],
    queryFn: () => epixStorage.adminOverview() as Promise<Overview>,
    refetchInterval: 30000,
  });

  const overview = overviewQuery.data;
  const onDone = (text: string) => {
    setError(null);
    setMessage(text);
    queryClient.invalidateQueries({ queryKey: ['storage-admin-overview'] });
  };
  const onFail = (err: unknown) => {
    setMessage(null);
    setError(apiError(err));
    queryClient.invalidateQueries({ queryKey: ['storage-admin-overview'] });
  };

  useEffect(() => {
    if (overview?.pool && !poolTouched) {
      const gb = overview.pool.capacity_bytes / GiB;
      setPoolInput(gb ? String(Math.round(gb * 1000) / 1000) : '0');
    }
  }, [overview?.pool, poolTouched]);

  const poolMutation = useMutation({
    mutationFn: (capacityGb: number) => epixStorage.setPool({ capacity_gb: capacityGb }),
    onSuccess: () => { setPoolTouched(false); onDone('Storage pool capacity saved.'); },
    onError: onFail,
  });

  const tierMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => epixStorage.saveTier(payload),
    onSuccess: () => { setTierForm(EMPTY_TIER); onDone('Storage plan saved.'); },
    onError: onFail,
  });

  const deleteTierMutation = useMutation({
    mutationFn: (id: number) => epixStorage.deleteTier(id),
    onSuccess: (result) => onDone((result as { retired?: boolean })?.retired ? 'Plan retired (kept for existing orders/subscribers).' : 'Plan deleted.'),
    onError: onFail,
  });

  const allocateMutation = useMutation({
    mutationFn: ({ photographerId, tierId }: { photographerId: number; tierId: number }) =>
      epixStorage.allocate(photographerId, tierId),
    onSuccess: () => onDone('Storage plan allocated.'),
    onError: onFail,
  });

  const confirmMutation = useMutation({
    mutationFn: ({ id, providerRef }: { id: string; providerRef: string }) => epixStorage.confirmOrder(id, providerRef),
    onSuccess: () => onDone('Payment confirmed and plan applied.'),
    onError: onFail,
  });

  const cancelOrderMutation = useMutation({
    mutationFn: (id: string) => epixStorage.adminCancelOrder(id),
    onSuccess: () => onDone('Order cancelled.'),
    onError: onFail,
  });

  const ackMutation = useMutation({
    mutationFn: (id: number) => epixStorage.ackAlert(id),
    onSuccess: () => onDone('Alert acknowledged.'),
    onError: onFail,
  });

  const reconcileMutation = useMutation({
    mutationFn: () => epixStorage.reconcile(),
    onSuccess: () => onDone('Usage recalculated from managed photos.'),
    onError: onFail,
  });

  const tiers = overview?.tiers || [];
  const activeTiers = useMemo(() => tiers.filter((tier) => tier.is_active), [tiers]);

  const pool = overview?.pool;
  const allocatedPct = pool && pool.capacity_bytes > 0
    ? Math.min(100, Math.round((pool.allocated_bytes / pool.capacity_bytes) * 1000) / 10)
    : 0;

  const handlePoolSave = (e: React.FormEvent) => {
    e.preventDefault();
    const gb = Number(poolInput);
    if (!Number.isFinite(gb) || gb < 0) {
      setError('Pool capacity must be zero or more GB.');
      return;
    }
    poolMutation.mutate(gb);
  };

  const handleTierSave = (e: React.FormEvent) => {
    e.preventDefault();
    const name = tierForm.name.trim();
    const quotaValue = Number(tierForm.quota_value);
    const price = Number(tierForm.price || '0');
    if (!name) { setError('Plan name is required.'); return; }
    if (!Number.isFinite(quotaValue) || quotaValue <= 0) { setError('Quota must be greater than zero.'); return; }
    if (!Number.isFinite(price) || price < 0) { setError('Price must be zero or more.'); return; }
    const quotaBytes = Math.round(quotaValue * (tierForm.quota_unit === 'GB' ? GiB : MiB));
    const payload: Record<string, unknown> = {
      name,
      quota_bytes: quotaBytes,
      price_cents: Math.round(price * 100),
      currency: (tierForm.currency || 'KES').trim().toUpperCase(),
      is_active: tierForm.is_active,
    };
    if (tierForm.id != null) payload.id = tierForm.id;
    if (tierForm.sort_order !== '' && Number.isInteger(Number(tierForm.sort_order))) {
      payload.sort_order = Number(tierForm.sort_order);
    }
    tierMutation.mutate(payload);
  };

  const startEditTier = (tier: Tier) => {
    const exactGb = tier.quota_bytes % GiB === 0;
    setTierForm({
      id: tier.id,
      name: tier.name,
      quota_value: exactGb ? String(tier.quota_bytes / GiB) : String(Math.round((tier.quota_bytes / MiB) * 100) / 100),
      quota_unit: exactGb ? 'GB' : 'MB',
      price: String(tier.price_cents / 100),
      currency: tier.currency || 'KES',
      is_active: tier.is_active,
      sort_order: String(tier.sort_order ?? ''),
    });
    setTab('tiers');
  };

  if (overviewQuery.isLoading && !overview) {
    return (
      <div className="flex items-center justify-center min-h-[300px] text-soft">
        <Loader2 className="w-5 h-5 mr-2 animate-spin" /> Loading storage console…
      </div>
    );
  }

  if (overviewQuery.isError && !overview) {
    return (
      <div className="rounded-lg border border-danger-line bg-danger-soft p-4 text-danger-text">
        <p className="font-medium">Could not load the storage console.</p>
        <p className="text-sm mt-1">{apiError(overviewQuery.error)}</p>
        <button type="button" onClick={() => overviewQuery.refetch()} className="mt-3 text-sm underline">Try again</button>
      </div>
    );
  }

  if (!overview) return null;

  const tabs: Array<{ key: Tab; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }> = [
    { key: 'overview', label: 'Overview', icon: HardDrive },
    { key: 'tiers', label: 'Plans', icon: Layers, count: tiers.length },
    { key: 'photographers', label: 'Photographers', icon: Users, count: overview.photographers.length },
    { key: 'orders', label: 'Orders', icon: Receipt, count: overview.orders.length },
    { key: 'alerts', label: 'Alerts', icon: Bell, count: overview.alerts.length },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-heading">Storage Console</h1>
          <p className="mt-1 text-sm text-soft">
            Pool capacity, sellable plans, photographer allocations, upgrade orders, and alerts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => reconcileMutation.mutate()}
            disabled={reconcileMutation.isPending}
            className={secondaryClass}
          >
            {reconcileMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            Reconcile usage
          </button>
          <button
            type="button"
            onClick={() => {
              queryClient.invalidateQueries({ queryKey: ['storage-admin-overview'] });
              overviewQuery.refetch();
            }}
            className={secondaryClass}
          >
            <RefreshCw className={`w-4 h-4 ${overviewQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {message && (
        <div className="flex items-start gap-3 rounded-lg border border-success-line bg-success-soft p-4 text-sm text-success-text">
          <CheckCircle2 className="w-5 h-5 mt-0.5" />
          <span className="flex-1">{message}</span>
          <button type="button" onClick={() => setMessage(null)} className="text-xs underline">Dismiss</button>
        </div>
      )}
      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-danger-line bg-danger-soft p-4 text-sm text-danger-text">
          <AlertTriangle className="w-5 h-5 mt-0.5" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-xs underline">Dismiss</button>
        </div>
      )}
      {!overview.ready && (
        <div className="rounded-lg border border-warning-line bg-warning-soft p-4 text-sm text-warning-text">
          Storage quota tables are not migrated yet. Run the backend migrations first.
        </div>
      )}
      {overview.ready && !overview.enforcement && (
        <div className="rounded-lg border border-info-line bg-info-soft p-4 text-sm text-info-text">
          Quota enforcement is off (pool capacity is 0). Set a pool capacity to start enforcing photographer quotas.
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-line pb-2">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                active ? 'bg-accent-soft text-accent-dark' : 'text-soft hover:bg-hover-soft hover:text-heading'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
              {item.count !== undefined && (
                <span className="rounded-full bg-fill px-1.5 py-0.5 text-[10px] font-semibold text-body">{item.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="rounded-lg border border-line bg-panel p-5">
            <h2 className="text-lg font-semibold text-heading">Storage pool</h2>
            <p className="mt-1 text-sm text-soft">
              Total capacity available across all photographers. Setting 0 GB turns quota enforcement off.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div>
                <p className="text-xs uppercase tracking-wide text-soft">Capacity</p>
                <p className="text-xl font-bold text-heading">{pool ? formatBytes(pool.capacity_bytes) : '—'}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-soft">Allocated</p>
                <p className="text-xl font-bold text-heading">{pool ? formatBytes(pool.allocated_bytes) : '—'}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-soft">Free (unallocated)</p>
                <p className="text-xl font-bold text-heading">{pool ? formatBytes(pool.free_bytes) : '—'}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-soft">Held by pending upgrades</p>
                <p className="text-xl font-bold text-heading">{pool ? formatBytes(pool.held_bytes) : '—'}</p>
              </div>
            </div>
            <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-fill">
              <div className="h-2.5 rounded-full bg-accent-dark transition-all" style={{ width: `${allocatedPct}%` }} />
            </div>
            <p className="mt-1 text-xs text-soft">{allocatedPct}% of the pool is allocated to photographers</p>
            <form onSubmit={handlePoolSave} className="mt-4 flex flex-wrap items-end gap-3">
              <div className="w-56">
                <label htmlFor="pool-gb" className="mb-1 block text-xs font-medium text-soft">Pool capacity (GB)</label>
                <input
                  id="pool-gb"
                  type="number"
                  min="0"
                  step="0.01"
                  value={poolInput}
                  onChange={(e) => { setPoolTouched(true); setPoolInput(e.target.value); }}
                  className={inputClass}
                />
              </div>
              <button type="submit" disabled={poolMutation.isPending} className={primaryClass}>
                {poolMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save capacity
              </button>
            </form>
            {pool && (
              <p className="mt-2 text-xs text-soft">
                In use: {formatBytes(pool.used_bytes)} · Reserved by uploads: {formatBytes(pool.reserved_bytes)} · Available for new upgrades: {formatBytes(pool.available_bytes)}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-line bg-panel p-4">
              <p className="text-xs uppercase tracking-wide text-soft">Photographers</p>
              <p className="mt-1 text-2xl font-bold text-heading">{overview.photographers.length}</p>
            </div>
            <div className="rounded-lg border border-line bg-panel p-4">
              <p className="text-xs uppercase tracking-wide text-soft">Sellable plans</p>
              <p className="mt-1 text-2xl font-bold text-heading">{activeTiers.length}</p>
            </div>
            <div className="rounded-lg border border-line bg-panel p-4">
              <p className="text-xs uppercase tracking-wide text-soft">Open alerts</p>
              <p className="mt-1 text-2xl font-bold text-heading">{overview.alerts.length}</p>
            </div>
          </div>
        </div>
      )}

      {tab === 'tiers' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[340px_1fr]">
          <form onSubmit={handleTierSave} className="rounded-lg border border-line bg-panel p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-heading">{tierForm.id != null ? 'Edit plan' : 'New plan'}</h2>
              {tierForm.id != null && (
                <button type="button" onClick={() => setTierForm(EMPTY_TIER)} className="text-xs text-soft underline">Cancel edit</button>
              )}
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="tier-name" className="mb-1 block text-xs font-medium text-soft">Name</label>
                <input id="tier-name" value={tierForm.name} onChange={(e) => setTierForm({ ...tierForm, name: e.target.value })} className={inputClass} placeholder="e.g. Starter 50 GB" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tier-quota" className="mb-1 block text-xs font-medium text-soft">Quota</label>
                  <input id="tier-quota" type="number" min="0" step="0.01" value={tierForm.quota_value} onChange={(e) => setTierForm({ ...tierForm, quota_value: e.target.value })} className={inputClass} placeholder="50" />
                </div>
                <div>
                  <label htmlFor="tier-unit" className="mb-1 block text-xs font-medium text-soft">Unit</label>
                  <select id="tier-unit" value={tierForm.quota_unit} onChange={(e) => setTierForm({ ...tierForm, quota_unit: e.target.value as 'MB' | 'GB' })} className={inputClass}>
                    <option value="MB">MB</option>
                    <option value="GB">GB</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tier-price" className="mb-1 block text-xs font-medium text-soft">Price</label>
                  <input id="tier-price" type="number" min="0" step="0.01" value={tierForm.price} onChange={(e) => setTierForm({ ...tierForm, price: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="tier-currency" className="mb-1 block text-xs font-medium text-soft">Currency</label>
                  <input id="tier-currency" value={tierForm.currency} maxLength={3} onChange={(e) => setTierForm({ ...tierForm, currency: e.target.value.toUpperCase() })} className={inputClass} />
                </div>
              </div>
              <div>
                <label htmlFor="tier-order" className="mb-1 block text-xs font-medium text-soft">Sort order (optional)</label>
                <input id="tier-order" type="number" step="1" value={tierForm.sort_order} onChange={(e) => setTierForm({ ...tierForm, sort_order: e.target.value })} className={inputClass} />
              </div>
              <label className="flex items-center gap-2 text-sm text-body">
                <input type="checkbox" checked={tierForm.is_active} onChange={(e) => setTierForm({ ...tierForm, is_active: e.target.checked })} />
                Active (visible to photographers for upgrades)
              </label>
              <button type="submit" disabled={tierMutation.isPending} className={primaryClass}>
                {tierMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : tierForm.id != null ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                {tierForm.id != null ? 'Save changes' : 'Create plan'}
              </button>
            </div>
          </form>

          <div className="rounded-lg border border-line bg-panel p-5">
            <h2 className="text-lg font-semibold text-heading">Plans</h2>
            {tiers.length === 0 ? (
              <p className="mt-3 text-sm text-soft">No storage plans yet. Create one on the left.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-soft">
                    <tr>
                      <th className="py-2 pr-3">Name</th>
                      <th className="py-2 pr-3">Quota</th>
                      <th className="py-2 pr-3">Price</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {tiers.map((tier) => (
                      <tr key={tier.id}>
                        <td className="py-2 pr-3 text-body">
                          <p className="font-medium text-heading">{tier.name}</p>
                          <p className="text-xs text-soft">Order {tier.sort_order}</p>
                        </td>
                        <td className="py-2 pr-3 text-body">{formatBytes(tier.quota_bytes)}</td>
                        <td className="py-2 pr-3 text-body">{tier.price_cents > 0 ? money(tier.price_cents, tier.currency) : 'Free'}</td>
                        <td className="py-2 pr-3">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tier.is_active ? 'bg-success-soft text-success-text' : 'bg-subtle text-soft'}`}>
                            {tier.is_active ? 'Active' : 'Retired'}
                          </span>
                        </td>
                        <td className="py-2 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button type="button" onClick={() => startEditTier(tier)} className="text-xs text-accent-dark underline">
                              <Pencil className="mr-1 inline w-3 h-3" />Edit
                            </button>
                            <button
                              type="button"
                              disabled={deleteTierMutation.isPending}
                              onClick={() => deleteTierMutation.mutate(tier.id)}
                              className="text-xs text-danger-text underline disabled:opacity-50"
                            >
                              <Trash2 className="mr-1 inline w-3 h-3" />Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'photographers' && (
        <div className="rounded-lg border border-line bg-panel p-5">
          <h2 className="text-lg font-semibold text-heading">Photographers</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-soft">
                <tr>
                  <th className="py-2 pr-3">Account</th>
                  <th className="py-2 pr-3">Plan</th>
                  <th className="py-2 pr-3">Used / Quota</th>
                  <th className="py-2 pr-3">Usage</th>
                  <th className="py-2 pr-3">Allocate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {overview.photographers.map((row) => {
                  const selected = allocTier[row.photographer_id] ?? (row.tier_id ? String(row.tier_id) : '');
                  return (
                    <tr key={row.photographer_id}>
                      <td className="py-3 pr-3">
                        <p className="font-medium text-heading">{row.username || row.email || `Admin #${row.photographer_id}`}</p>
                        <p className="text-xs text-soft">{row.email || '—'} · {row.role}</p>
                      </td>
                      <td className="py-3 pr-3">
                        <span className="rounded-full bg-subtle px-2 py-0.5 text-xs text-body">{row.tier_name || 'No plan'}</span>
                      </td>
                      <td className="py-3 pr-3 text-body">
                        {formatBytes(row.used_bytes)} / {row.quota_bytes > 0 ? formatBytes(row.quota_bytes) : '—'}
                        {row.reserved_bytes > 0 && (
                          <p className="text-xs text-soft">{formatBytes(row.reserved_bytes)} reserved</p>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badgeClass(row.warning)}`}>
                          {row.usage_percent}%
                        </span>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={selected}
                            onChange={(e) => setAllocTier({ ...allocTier, [row.photographer_id]: e.target.value })}
                            className="rounded-lg border border-line bg-panel px-2 py-1.5 text-xs text-heading"
                          >
                            <option value="">Select plan…</option>
                            {activeTiers.map((tier) => (
                              <option key={tier.id} value={tier.id}>{tier.name} ({formatBytes(tier.quota_bytes)})</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!selected || allocateMutation.isPending}
                            onClick={() => allocateMutation.mutate({ photographerId: row.photographer_id, tierId: Number(selected) })}
                            className={primaryClass}
                          >
                            Apply
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="rounded-lg border border-line bg-panel p-5">
          <h2 className="text-lg font-semibold text-heading">Upgrade orders</h2>
          {overview.orders.length === 0 ? (
            <p className="mt-3 text-sm text-soft">No upgrade orders yet.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-soft">
                  <tr>
                    <th className="py-2 pr-3">Created</th>
                    <th className="py-2 pr-3">Photographer</th>
                    <th className="py-2 pr-3">Plan</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Payment</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {overview.orders.map((order) => {
                    const canConfirm = (order.status === 'pending' && order.provider !== 'stripe') || order.status === 'paid';
                    const canCancel = order.status === 'pending';
                    const refValue = providerRefs[order.id] ?? order.provider_ref ?? '';
                    return (
                      <tr key={order.id}>
                        <td className="py-3 pr-3 text-body">
                          {order.created_at ? new Date(order.created_at).toLocaleString() : '—'}
                          {order.expires_at && order.status === 'pending' && (
                            <p className="text-xs text-soft">Expires {new Date(order.expires_at).toLocaleString()}</p>
                          )}
                        </td>
                        <td className="py-3 pr-3">
                          <p className="text-body">{order.photographer_username || order.photographer_email || `Admin #${order.photographer_id}`}</p>
                          {order.photographer_email && order.photographer_username && (
                            <p className="text-xs text-soft">{order.photographer_email}</p>
                          )}
                        </td>
                        <td className="py-3 pr-3 text-body">
                          {order.from_tier_name || 'No plan'} → {order.to_tier_name || `Plan #${order.to_tier_id}`}
                          <p className="text-xs text-soft">+{formatBytes(order.quota_delta_bytes)}</p>
                        </td>
                        <td className="py-3 pr-3 text-body">{money(order.amount_cents, order.currency)}</td>
                        <td className="py-3 pr-3">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                            order.status === 'applied'
                              ? 'bg-success-soft text-success-text'
                              : order.status === 'paid' || order.status === 'pending'
                                ? 'bg-warning-soft text-warning-text'
                                : 'bg-subtle text-soft'
                          }`}>
                            {order.status}
                          </span>
                          {order.last_error && <p className="mt-1 max-w-[220px] text-xs text-danger-text">{order.last_error}</p>}
                        </td>
                        <td className="py-3 pr-3">
                          <p className="text-xs text-body">{order.provider || '—'}</p>
                          {order.provider_ref && <p className="font-mono text-xs text-soft">{order.provider_ref}</p>}
                          {order.provider === 'stripe' && order.status === 'pending' && (
                            <p className="text-xs text-soft">Applies automatically from the Stripe callback</p>
                          )}
                          {canConfirm && (
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <input
                                value={refValue}
                                onChange={(e) => setProviderRefs({ ...providerRefs, [order.id]: e.target.value })}
                                placeholder="Verified payment reference"
                                className="w-44 rounded-lg border border-line bg-panel px-2 py-1.5 text-xs text-heading"
                              />
                              <button
                                type="button"
                                disabled={!refValue.trim() || confirmMutation.isPending}
                                onClick={() => confirmMutation.mutate({ id: order.id, providerRef: refValue.trim() })}
                                className={primaryClass}
                              >
                                Confirm
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-3 text-right">
                          {canCancel && (
                            <button
                              type="button"
                              disabled={cancelOrderMutation.isPending}
                              onClick={() => cancelOrderMutation.mutate(order.id)}
                              className="text-xs text-danger-text underline disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'alerts' && (
        <div className="rounded-lg border border-line bg-panel p-5">
          <h2 className="text-lg font-semibold text-heading">Alerts</h2>
          {overview.alerts.length === 0 ? (
            <p className="mt-3 text-sm text-soft">No open alerts.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {overview.alerts.map((alert) => (
                <li key={alert.id} className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-warning-line bg-warning-soft p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-warning-text">{alert.kind.replace(/_/g, ' ')}</p>
                    <p className="mt-0.5 text-sm text-body break-words">{alert.message}</p>
                    <p className="mt-1 text-xs text-soft">
                      {alert.created_at ? new Date(alert.created_at).toLocaleString() : ''}
                      {alert.photographer_email ? ` · ${alert.photographer_email}` : ''}
                      {alert.order_id ? ` · Order ${alert.order_id}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={ackMutation.isPending}
                    onClick={() => ackMutation.mutate(alert.id)}
                    className={secondaryClass}
                  >
                    <X className="w-4 h-4" /> Acknowledge
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

export default StorageConsolePage;

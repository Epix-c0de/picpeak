import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, ArrowUpCircle, CheckCircle2, CreditCard, HardDrive,
  Loader2, RefreshCw, XCircle,
} from 'lucide-react';
import { epixStorage } from '../../epix/lib/api';
import { formatBytes } from '../../utils/formatBytes';

type StorageTier = {
  id: number;
  name: string;
  quota_bytes: number;
  price_cents: number;
  currency: string;
  is_active: boolean;
  sort_order: number;
  delta_bytes?: number;
  available?: boolean;
};

type PoolSnapshot = {
  capacity_bytes: number;
  allocated_bytes: number;
  free_bytes: number;
  available_bytes: number;
  held_bytes: number;
};

type StorageStatus = {
  ready: boolean;
  enforcement: boolean;
  photographer_id: number;
  tier: StorageTier | null;
  tier_id: number | null;
  quota_bytes: number;
  used_bytes: number;
  reserved_bytes: number;
  available_bytes: number;
  usage_percent: number;
  warning: 'none' | 'warning' | 'critical';
  pool: PoolSnapshot | null;
  upgrade_options: StorageTier[];
  upgrades_available: boolean;
  upgrades_unavailable_reason: string | null;
};

type StorageOrder = {
  id: string;
  photographer_id: number;
  to_tier_id: number;
  tier_name?: string | null;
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
  applied_at: string | null;
};

type UpgradeResult = {
  provider: 'free' | 'stripe' | 'manual';
  checkout_url: string | null;
  order: StorageOrder;
  payment_instructions: {
    reference: string;
    amount_cents: number;
    currency: string;
    text: string;
  } | null;
};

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

const statusLabel = (status: string) => status.charAt(0).toUpperCase() + status.slice(1);

export const MyStoragePage: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const upgradeState = searchParams.get('upgrade');
  const [settling, setSettling] = useState(upgradeState === 'success');
  const [manual, setManual] = useState<UpgradeResult['payment_instructions']>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const statusQuery = useQuery<StorageStatus>({
    queryKey: ['storage-status'],
    queryFn: () => epixStorage.status() as Promise<StorageStatus>,
    refetchInterval: settling ? 4000 : 30000,
  });

  const ordersQuery = useQuery<StorageOrder[]>({
    queryKey: ['storage-orders'],
    queryFn: async () => {
      const data = (await epixStorage.orders()) as { orders?: StorageOrder[] };
      return data.orders || [];
    },
    refetchInterval: 30000,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['storage-status'] });
    queryClient.invalidateQueries({ queryKey: ['storage-orders'] });
  };

  const upgradeMutation = useMutation({
    mutationFn: (tierId: number) => epixStorage.upgrade(tierId) as Promise<UpgradeResult>,
    onSuccess: (result) => {
      setError(null);
      if (result.checkout_url) {
        window.location.href = result.checkout_url;
        return;
      }
      if (result.provider === 'manual' && result.payment_instructions) {
        setManual(result.payment_instructions);
        setNotice('Upgrade order created. Complete the payment below.');
      } else {
        setManual(null);
        setNotice('Your storage plan has been upgraded.');
      }
      refresh();
    },
    onError: (err) => {
      setManual(null);
      setNotice(null);
      setError(apiError(err));
      refresh();
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => epixStorage.cancelOrder(id),
    onSuccess: () => {
      setError(null);
      setNotice('Order cancelled.');
      refresh();
    },
    onError: (err) => setError(apiError(err)),
  });

  const status = statusQuery.data;
  const orders = ordersQuery.data || [];

  const percent = useMemo(() => {
    if (!status || !status.quota_bytes) return 0;
    return Math.min(100, Math.round((status.used_bytes / status.quota_bytes) * 1000) / 10);
  }, [status]);

  const clearUpgradeParam = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('upgrade');
    next.delete('order');
    setSearchParams(next, { replace: true });
    setSettling(false);
  };

  if (statusQuery.isLoading && !status) {
    return (
      <div className="flex items-center justify-center min-h-[300px] text-soft">
        <Loader2 className="w-5 h-5 mr-2 animate-spin" /> Loading storage…
      </div>
    );
  }

  if (statusQuery.isError && !status) {
    return (
      <div className="rounded-lg border border-danger-line bg-danger-soft p-4 text-danger-text">
        <p className="font-medium">Could not load your storage status.</p>
        <p className="text-sm mt-1">{apiError(statusQuery.error)}</p>
        <button type="button" onClick={() => statusQuery.refetch()} className="mt-3 text-sm underline">Try again</button>
      </div>
    );
  }

  if (!status) return null;

  const overQuota = status.quota_bytes > 0 && status.used_bytes >= status.quota_bytes;
  const barColor = status.warning === 'critical'
    ? 'bg-danger'
    : status.warning === 'warning'
      ? 'bg-warning'
      : 'bg-accent-dark';
  const tierName = status.tier?.name || 'No plan assigned';

  const unavailableText =
    status.upgrades_unavailable_reason === 'pool_full'
      ? 'Upgrades unavailable: the storage pool is full. Please try again later.'
      : status.upgrades_unavailable_reason === 'no_upgrade_plan'
        ? 'No larger storage plans are available right now.'
        : 'Storage upgrades are not available yet.';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-heading">My Storage</h1>
          <p className="mt-1 text-sm text-soft">
            Your storage plan, usage, and upgrade options. Only original photos count toward your quota.
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm text-body hover:bg-hover-soft"
        >
          <RefreshCw className={`w-4 h-4 ${statusQuery.isFetching ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {upgradeState === 'success' && (
        <div className="flex items-start gap-3 rounded-lg border border-success-line bg-success-soft p-4">
          <CheckCircle2 className="w-5 h-5 text-success-text mt-0.5" />
          <div className="flex-1 text-sm">
            <p className="font-medium text-success-text">Payment received</p>
            <p className="text-body mt-0.5">
              Your upgrade is being activated as soon as the payment provider confirms it. This page refreshes automatically.
            </p>
          </div>
          <button type="button" onClick={clearUpgradeParam} className="text-xs underline text-body">Dismiss</button>
        </div>
      )}
      {upgradeState === 'cancelled' && (
        <div className="flex items-start gap-3 rounded-lg border border-line bg-subtle p-4">
          <XCircle className="w-5 h-5 text-soft mt-0.5" />
          <div className="flex-1 text-sm">
            <p className="font-medium text-heading">Checkout cancelled</p>
            <p className="text-soft mt-0.5">No payment was taken. You can pick a plan whenever you are ready.</p>
          </div>
          <button type="button" onClick={clearUpgradeParam} className="text-xs underline text-body">Dismiss</button>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-3 rounded-lg border border-info-line bg-info-soft p-4 text-sm text-info-text">
          <CheckCircle2 className="w-5 h-5 mt-0.5" />
          <span className="flex-1">{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs underline">Dismiss</button>
        </div>
      )}
      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-danger-line bg-danger-soft p-4 text-sm text-danger-text">
          <AlertTriangle className="w-5 h-5 mt-0.5" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-xs underline">Dismiss</button>
        </div>
      )}

      {!status.ready && (
        <div className="rounded-lg border border-line bg-subtle p-4 text-sm text-soft">
          The storage quota system is not initialized on this server yet.
        </div>
      )}
      {status.ready && !status.enforcement && (
        <div className="rounded-lg border border-info-line bg-info-soft p-4 text-sm text-info-text">
          Storage quota enforcement is not configured yet, so uploads are not limited at the moment.
        </div>
      )}

      {status.ready && overQuota && (
        <div className="flex items-start gap-3 rounded-lg border border-danger-line bg-danger-soft p-4">
          <AlertTriangle className="w-5 h-5 text-danger-text mt-0.5" />
          <div className="text-sm">
            <p className="font-medium text-danger-text">Storage full — new uploads are paused</p>
            <p className="text-body mt-0.5">
              You have used all of your storage quota. Existing galleries and photos stay online and available.
              Delete some photos or upgrade your plan to upload more.
            </p>
          </div>
        </div>
      )}
      {status.ready && !overQuota && status.warning !== 'none' && (
        <div
          className={`flex items-start gap-3 rounded-lg border p-4 ${
            status.warning === 'critical'
              ? 'border-danger-line bg-danger-soft'
              : 'border-warning-line bg-warning-soft'
          }`}
        >
          <AlertTriangle className={`w-5 h-5 mt-0.5 ${status.warning === 'critical' ? 'text-danger-text' : 'text-warning-text'}`} />
          <div className="text-sm">
            <p className={`font-medium ${status.warning === 'critical' ? 'text-danger-text' : 'text-warning-text'}`}>
              {status.warning === 'critical'
                ? `Storage almost full — ${status.usage_percent}% used`
                : `Storage warning — ${status.usage_percent}% used`}
            </p>
            <p className="text-body mt-0.5">
              {status.warning === 'critical'
                ? 'Uploads will stop soon. Upgrade your plan or free up space.'
                : 'You are approaching your storage limit. Consider upgrading your plan.'}
            </p>
          </div>
        </div>
      )}

      {/* Quota overview */}
      <div className="rounded-lg border border-line bg-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-accent-soft p-2">
              <HardDrive className="w-5 h-5 text-accent-dark" />
            </div>
            <div>
              <p className="text-sm font-semibold text-heading">{tierName}</p>
              <p className="text-xs text-soft">
                {status.tier
                  ? `${formatBytes(status.tier.quota_bytes)} plan${status.tier.price_cents > 0 ? ` · ${money(status.tier.price_cents, status.tier.currency)}` : ' · Free'}`
                  : 'Choose a plan below to get started'}
              </p>
            </div>
          </div>
          {status.upgrades_available && (
            <a href="#storage-upgrades" className="inline-flex items-center gap-2 rounded-lg bg-accent-dark px-3 py-2 text-sm font-medium text-white hover:opacity-90">
              <ArrowUpCircle className="w-4 h-4" /> Upgrade
            </a>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-soft">Used</p>
            <p className="text-xl font-bold text-heading">{formatBytes(status.used_bytes)}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-soft">Quota</p>
            <p className="text-xl font-bold text-heading">{status.quota_bytes > 0 ? formatBytes(status.quota_bytes) : '—'}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-soft">Available</p>
            <p className="text-xl font-bold text-heading">{formatBytes(status.available_bytes)}</p>
          </div>
        </div>

        <div className="mt-4 w-full rounded-full bg-fill h-2.5 overflow-hidden">
          <div className={`${barColor} h-2.5 rounded-full transition-all duration-300`} style={{ width: `${percent}%` }} />
        </div>
        <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-xs text-soft">
          <span>{status.quota_bytes > 0 ? `${percent}% of your quota` : 'No quota allocated'}</span>
          <span>
            {status.reserved_bytes > 0 ? `${formatBytes(status.reserved_bytes)} reserved by uploads in progress` : 'Originals only — thumbnails are free'}
          </span>
        </div>
      </div>

      {/* Upgrade options */}
      <div id="storage-upgrades" className="rounded-lg border border-line bg-panel p-5">
        <div className="flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-accent-dark" />
          <h2 className="text-lg font-semibold text-heading">Storage plans</h2>
        </div>
        <p className="mt-1 text-sm text-soft">
          Pick a larger plan. Upgrades are applied after payment is verified.
        </p>

        {!status.upgrades_available ? (
          <div className="mt-4 flex items-start gap-3 rounded-lg border border-warning-line bg-warning-soft p-4 text-sm">
            <AlertTriangle className="w-5 h-5 text-warning-text mt-0.5" />
            <div>
              <p className="font-medium text-warning-text">Upgrades unavailable</p>
              <p className="text-body mt-0.5">{unavailableText}</p>
            </div>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {(status.upgrade_options || []).map((tier) => {
              const price = tier.price_cents > 0 ? money(tier.price_cents, tier.currency) : 'Free';
              const delta = tier.delta_bytes ?? Math.max(0, tier.quota_bytes - status.quota_bytes);
              const disabled = !tier.available || upgradeMutation.isPending;
              return (
                <div key={tier.id} className="flex flex-col justify-between rounded-lg border border-line bg-subtle p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-heading">{tier.name}</p>
                      <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-dark">
                        {formatBytes(tier.quota_bytes)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-soft">{delta > 0 ? `+${formatBytes(delta)} more than now` : 'More storage'}</p>
                    <p className="mt-2 text-lg font-bold text-heading">{price}</p>
                  </div>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => upgradeMutation.mutate(tier.id)}
                    className={`mt-4 inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                      disabled
                        ? 'cursor-not-allowed bg-fill text-muted'
                        : 'bg-accent-dark text-white hover:opacity-90'
                    }`}
                  >
                    {upgradeMutation.isPending && upgradeMutation.variables === tier.id && (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    )}
                    {!tier.available ? 'Pool full' : tier.price_cents > 0 ? 'Upgrade' : 'Switch to this plan'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {manual && (
          <div className="mt-4 rounded-lg border border-info-line bg-info-soft p-4 text-sm">
            <p className="font-medium text-info-text">Complete your payment</p>
            <p className="mt-1 text-body">{manual.text}</p>
            <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-soft">Reference</dt>
                <dd className="font-mono font-semibold text-heading">{manual.reference}</dd>
              </div>
              <div>
                <dt className="text-xs text-soft">Amount</dt>
                <dd className="font-semibold text-heading">{money(manual.amount_cents, manual.currency)}</dd>
              </div>
            </dl>
          </div>
        )}
      </div>

      {/* Orders */}
      {orders.length > 0 && (
        <div className="rounded-lg border border-line bg-panel p-5">
          <h2 className="text-lg font-semibold text-heading">Recent orders</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-soft">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Plan</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td className="py-2 pr-3 text-body">{order.created_at ? new Date(order.created_at).toLocaleString() : '—'}</td>
                    <td className="py-2 pr-3 text-body">{order.tier_name || `Plan #${order.to_tier_id}`}</td>
                    <td className="py-2 pr-3 text-body">{money(order.amount_cents, order.currency)}</td>
                    <td className="py-2 pr-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        order.status === 'applied'
                          ? 'bg-success-soft text-success-text'
                          : order.status === 'pending' || order.status === 'paid'
                            ? 'bg-warning-soft text-warning-text'
                            : 'bg-subtle text-soft'
                      }`}>
                        {statusLabel(order.status)}
                      </span>
                    </td>
                    <td className="py-2 text-right">
                      {order.status === 'pending' && (
                        <button
                          type="button"
                          disabled={cancelMutation.isPending}
                          onClick={() => cancelMutation.mutate(order.id)}
                          className="text-xs text-danger-text underline disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default MyStoragePage;

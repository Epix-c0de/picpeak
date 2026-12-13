import React, { useState, useEffect, useCallback } from 'react';
import { EpixPage, EpixStatCard, EpixCard } from '../../components/EpixPage';
import { epixSettings, epixSms } from '../../lib/api';
import { Package, HardDrive, MessageSquare, ShoppingBag, Clock, XCircle } from 'lucide-react';

type SmsPackage = { id: string; name: string; sms_count: number; price: number };
type StorageTier = { id: string; name: string; [k: string]: unknown };

const DeliveryPage: React.FC = () => {
  const [balance, setBalance] = useState(0);
  const [smsPackages, setSmsPackages] = useState<SmsPackage[]>([]);
  const [storageTiers, setStorageTiers] = useState<StorageTier[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [delivery, credits, logRes] = await Promise.all([
        epixSettings.delivery.get(),
        epixSms.credits(),
        epixSms.logs(),
      ]);
      setSmsPackages(delivery.smsPackages || []);
      setStorageTiers(delivery.storageTiers || []);
      setBalance(credits.balance ?? 0);
      setLogs(logRes.logs || []);
    } catch { /* empty */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const buySms = async (pkg: SmsPackage) => {
    if (!phone.trim()) {
      setNotice({ kind: 'err', text: 'Enter the M-Pesa phone number first.' });
      return;
    }
    setBuying(pkg.id);
    setNotice(null);
    try {
      await epixSms.buy({ package_id: pkg.id, phone: phone.trim() });
      setNotice({ kind: 'ok', text: `STK push sent for ${pkg.name}. Approve it on your phone.` });
      setPhone('');
      load();
    } catch (e: any) {
      setNotice({ kind: 'err', text: e?.response?.data?.error || 'Purchase is temporarily unavailable.' });
    }
    setBuying(null);
  };

  const buyStorage = (tier: StorageTier) => {
    setNotice({
      kind: 'err',
      text: `Storage upgrades for ${tier.name} are billed by the platform team — contact Support to upgrade.`,
    });
  };

  if (loading) {
    return (
      <EpixPage title="Delivery" subtitle="Credits and storage that keep galleries moving">
        <div className="py-16 text-center text-neutral-400">Loading delivery options...</div>
      </EpixPage>
    );
  }

  return (
    <EpixPage title="Delivery" subtitle="Credits and storage that keep galleries moving">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <EpixStatCard label="SMS Balance" value={balance.toLocaleString()} icon={<MessageSquare className="w-4 h-4" />} accent />
        <EpixStatCard label="SMS Packages" value={smsPackages.length} icon={<ShoppingBag className="w-4 h-4" />} />
        <EpixStatCard label="Storage Tiers" value={storageTiers.length} icon={<HardDrive className="w-4 h-4" />} />
      </div>

      {notice && (
        <p className={`rounded-lg px-4 py-3 text-sm ${
          notice.kind === 'ok'
            ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400'
            : 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400'
        }`}>
          {notice.text}
        </p>
      )}

      {/* Phone for STK */}
      <EpixCard title="M-Pesa number" description="Used for STK pushes when you buy credits">
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="07XX XXX XXX"
          className="w-full sm:w-80 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-accent-dark"
        />
      </EpixCard>

      {/* SMS packages */}
      <div>
        <p className="mb-3 text-xs font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
          SMS Credits
        </p>
        {smsPackages.length === 0 ? (
          <div className="text-center py-10 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600">
            <Package className="mx-auto mb-2 w-6 h-6 text-neutral-400" />
            <p className="text-neutral-500 dark:text-neutral-400">No SMS packages available</p>
            <p className="text-neutral-400 text-sm mt-1">Packages are set by the platform admin</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {smsPackages.map((pkg) => (
              <div key={pkg.id} className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent-dark/10 text-accent-dark">
                    <MessageSquare className="w-5 h-5" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{pkg.name}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{pkg.sms_count.toLocaleString()} SMS</p>
                  </div>
                </div>
                <p className="mt-3 text-2xl font-black text-neutral-900 dark:text-neutral-100">
                  KES {Number(pkg.price).toLocaleString()}
                </p>
                <button
                  onClick={() => buySms(pkg)}
                  disabled={buying !== null}
                  className="mt-4 w-full rounded-lg bg-accent-dark px-3 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  {buying === pkg.id ? 'Sending STK push...' : 'Buy Now'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Storage tiers */}
      <div>
        <p className="mb-3 text-xs font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
          Cloud Storage
        </p>
        {storageTiers.length === 0 ? (
          <div className="text-center py-10 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600">
            <HardDrive className="mx-auto mb-2 w-6 h-6 text-neutral-400" />
            <p className="text-neutral-500 dark:text-neutral-400">Storage tiers are not published yet</p>
            <p className="text-neutral-400 text-sm mt-1">Galleries are hosted on the platform's storage pool</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {storageTiers.map((tier) => (
              <div key={tier.id} className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent-dark/10 text-accent-dark">
                    <HardDrive className="w-5 h-5" />
                  </span>
                  <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{tier.name}</p>
                </div>
                <button
                  onClick={() => buyStorage(tier)}
                  className="mt-4 w-full rounded-lg border border-accent-dark/40 px-3 py-2 text-sm font-semibold text-accent-dark hover:bg-accent-dark/5"
                >
                  Upgrade
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SMS history */}
      <div>
        <p className="mb-3 text-xs font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
          Recent SMS Activity
        </p>
        {logs.length === 0 ? (
          <div className="text-center py-10 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600">
            <Clock className="mx-auto mb-2 w-6 h-6 text-neutral-400" />
            <p className="text-neutral-500 dark:text-neutral-400">No SMS activity yet</p>
          </div>
        ) : (
          <div className="space-y-2">
            {logs.slice(0, 10).map((l) => (
              <div key={l.id} className="flex items-center gap-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-3.5">
                <MessageSquare className="w-4 h-4 flex-shrink-0 text-neutral-400" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    {l.clients?.name || l.phone_number || '—'}
                  </p>
                  <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{l.message || '—'}</p>
                </div>
                <span className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                  l.status === 'failed'
                    ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                    : 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                }`}>
                  {l.status || 'sent'}
                </span>
                <span className="text-xs text-neutral-400">
                  {new Date(l.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}
                </span>
                {l.status === 'failed' && <XCircle className="w-4 h-4 flex-shrink-0 text-red-500" />}
              </div>
            ))}
          </div>
        )}
      </div>
    </EpixPage>
  );
};

export default DeliveryPage;

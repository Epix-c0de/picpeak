import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { EpixPage, EpixStatCard, EpixCard } from '../../components/EpixPage';
import { epixSms } from '../../lib/api';
import { Smartphone, Package, MessageSquare, XCircle, Clock, CheckCircle2 } from 'lucide-react';

type SmsPackage = {
  id: string;
  name: string;
  sms_count: number;
  price: number;
  is_active: boolean | null;
};

type SmsLog = {
  id: string;
  phone_number: string | null;
  message: string | null;
  status: string | null;
  created_at: string;
  clients: { name: string } | null;
};

const maskPhone = (phone: string) =>
  phone && phone.length >= 9 ? phone.slice(0, 5) + '***' + phone.slice(-2) : phone || '—';

const LOG_STATUS: Record<string, string> = {
  sent: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  delivered: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  success: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  pending: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
  failed: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
};

const SMSCreditsPage: React.FC = () => {
  const [balance, setBalance] = useState(0);
  const [packages, setPackages] = useState<SmsPackage[]>([]);
  const [logs, setLogs] = useState<SmsLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [credits, logRes] = await Promise.all([epixSms.credits(), epixSms.logs()]);
      setBalance(credits.balance ?? 0);
      setPackages(credits.packages || []);
      setLogs(logRes.logs || []);
    } catch { /* empty */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => ({
    total: logs.length,
    sent: logs.filter((l) => ['sent', 'delivered', 'success'].includes(l.status || '')).length,
    failed: logs.filter((l) => l.status === 'failed').length,
  }), [logs]);

  const buy = async (pkg: SmsPackage) => {
    if (!phone.trim()) {
      setNotice({ kind: 'err', text: 'Enter the M-Pesa phone number to receive the STK push.' });
      return;
    }
    setBuying(pkg.id);
    setNotice(null);
    try {
      await epixSms.buy({ package_id: pkg.id, phone: phone.trim() });
      setNotice({ kind: 'ok', text: `STK push sent for ${pkg.name}. Enter your M-Pesa PIN to confirm.` });
      setPhone('');
      load();
    } catch (e: any) {
      setNotice({
        kind: 'err',
        text: e?.response?.data?.error || 'Purchase is temporarily unavailable.',
      });
    }
    setBuying(null);
  };

  if (loading) {
    return (
      <EpixPage title="SMS Credits" subtitle="Balance, packages and SMS history">
        <div className="py-16 text-center text-neutral-400">Loading SMS credits...</div>
      </EpixPage>
    );
  }

  return (
    <EpixPage title="SMS Credits" subtitle="Balance, packages and SMS history">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <EpixStatCard label="Credit Balance" value={balance.toLocaleString()} icon={<Smartphone className="w-4 h-4" />} accent />
        <EpixStatCard label="SMS Sent" value={stats.sent} icon={<MessageSquare className="w-4 h-4" />} />
        <EpixStatCard label="Failed" value={stats.failed} icon={<XCircle className="w-4 h-4" />} />
        <EpixStatCard label="Total Log Entries" value={stats.total} icon={<Clock className="w-4 h-4" />} />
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

      {/* Buy phone */}
      <EpixCard title="Refill via M-Pesa" description="Enter your number — we'll send an STK push for you to approve">
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="07XX XXX XXX"
            className="flex-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-accent-dark"
          />
          <p className="self-center text-xs text-neutral-400">
            Balance updates after Safaricom confirms the payment.
          </p>
        </div>
      </EpixCard>

      {/* Packages */}
      <div>
        <p className="mb-3 text-xs font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
          Credit Packages
        </p>
        {packages.length === 0 ? (
          <div className="text-center py-12 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600">
            <Package className="mx-auto mb-2 w-6 h-6 text-neutral-400" />
            <p className="text-neutral-500 dark:text-neutral-400">No packages available</p>
            <p className="text-neutral-400 text-sm mt-1">Packages are set by the platform team</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {packages.map((pkg) => (
              <div
                key={pkg.id}
                className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-5"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent-dark/10 text-accent-dark">
                    <MessageSquare className="w-5 h-5" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{pkg.name}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {pkg.sms_count.toLocaleString()} SMS
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-2xl font-black text-neutral-900 dark:text-neutral-100">
                  KES {Number(pkg.price).toLocaleString()}
                </p>
                <p className="text-[11px] text-neutral-400">
                  KES {Math.round(Number(pkg.price) / pkg.sms_count)} per SMS
                </p>
                <button
                  onClick={() => buy(pkg)}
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

      {/* History */}
      <div>
        <p className="mb-3 text-xs font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
          SMS History
        </p>
        {logs.length === 0 ? (
          <div className="text-center py-12 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600">
            <p className="text-neutral-500 dark:text-neutral-400">No SMS sent yet</p>
            <p className="text-neutral-400 text-sm mt-1">Messages you send to clients appear here</p>
          </div>
        ) : (
          <div className="space-y-2">
            {logs.slice(0, 50).map((l) => (
              <div
                key={l.id}
                className="flex items-center gap-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-3.5"
              >
                <span className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg ${
                  l.status === 'failed' ? 'bg-red-50 dark:bg-red-900/20 text-red-500' : 'bg-accent-dark/10 text-accent-dark'
                }`}>
                  <MessageSquare className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    {l.clients?.name || maskPhone(l.phone_number || '')}
                  </p>
                  <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{l.message || '—'}</p>
                </div>
                <span className={`hidden sm:inline rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                  LOG_STATUS[l.status || ''] || 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
                }`}>
                  {l.status || 'unknown'}
                </span>
                <span className="flex-shrink-0 text-xs text-neutral-400">
                  {new Date(l.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </span>
                {['sent', 'delivered', 'success'].includes(l.status || '') ? (
                  <CheckCircle2 className="hidden sm:block w-4 h-4 flex-shrink-0 text-green-500" />
                ) : l.status === 'failed' ? (
                  <XCircle className="hidden sm:block w-4 h-4 flex-shrink-0 text-red-500" />
                ) : (
                  <Clock className="hidden sm:block w-4 h-4 flex-shrink-0 text-amber-500" />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </EpixPage>
  );
};

export default SMSCreditsPage;

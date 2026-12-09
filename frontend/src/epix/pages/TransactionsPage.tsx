import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { EpixPage, EpixStatCard } from '../components/EpixPage';
import { epixTransactions } from '../lib/api';
import { Search, TrendingUp, Clock, XCircle } from 'lucide-react';

type Transaction = {
  id: string;
  phone_number: string;
  amount: number;
  status: 'pending' | 'success' | 'failed' | 'cancelled';
  mpesa_receipt_number: string | null;
  created_at: string;
  clients: { id: string; name: string } | null;
  payment_gateways: { shortcode: string | null; till_number: string | null } | null;
};

type StatusFilter = 'all' | 'success' | 'pending' | 'failed';

const formatCurrency = (amount: number) => `KES ${amount.toLocaleString()}`;
const maskPhone = (phone: string) =>
  phone.length >= 9 ? phone.slice(0, 5) + '***' + phone.slice(-2) : phone;

const STATUS_STYLES: Record<string, string> = {
  success:  'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  pending:  'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
  failed:   'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  cancelled:'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400',
};

const STATUS_DOT: Record<string, string> = {
  success:  'bg-green-500',
  pending:  'bg-amber-500',
  failed:   'bg-red-500',
  cancelled:'bg-neutral-400',
};

const TransactionsPage: React.FC = () => {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const loadTransactions = useCallback(async () => {
    try {
      const res = await epixTransactions.list({ limit: 200 });
      setTransactions(res.transactions || []);
    } catch { /* empty */ }
    setLoading(false);
  }, []);

  useEffect(() => { loadTransactions(); }, [loadTransactions]);

  const stats = useMemo(() => {
    const success = transactions.filter(t => t.status === 'success');
    const pending = transactions.filter(t => t.status === 'pending');
    const failed = transactions.filter(t => t.status === 'failed');
    const totalRevenue = success.reduce((sum, t) => sum + Number(t.amount), 0);
    const successRate = transactions.length > 0 ? Math.round((success.length / transactions.length) * 100) : 0;
    return { total: transactions.length, success: success.length, pending: pending.length, failed: failed.length, totalRevenue, successRate };
  }, [transactions]);

  const filtered = useMemo(() => {
    return transactions.filter(t => {
      const q = search.toLowerCase();
      const matchesSearch =
        t.phone_number.includes(search) ||
        t.mpesa_receipt_number?.toLowerCase().includes(q) ||
        t.clients?.name?.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || t.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [transactions, search, statusFilter]);

  return (
    <EpixPage title="Transactions" subtitle="View all M-Pesa payments from clients">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <EpixStatCard label="Total Revenue" value={formatCurrency(stats.totalRevenue)} icon={<TrendingUp className="w-4 h-4" />} accent />
        <EpixStatCard label="Success Rate" value={`${stats.successRate}%`} icon={<TrendingUp className="w-4 h-4" />} />
        <EpixStatCard label="Pending" value={stats.pending} icon={<Clock className="w-4 h-4" />} />
        <EpixStatCard label="Failed" value={stats.failed} icon={<XCircle className="w-4 h-4" />} />
      </div>

      {/* Search + Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by phone, receipt, or client name..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-accent-dark"
          />
        </div>
        <div className="flex gap-1.5">
          {(['all', 'success', 'pending', 'failed'] as StatusFilter[]).map(f => (
            <button
              key={f}
              onClick={() => setStatusFilter(f)}
              className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                statusFilter === f
                  ? 'bg-accent-dark text-white'
                  : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'
              }`}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Transaction List */}
      {loading ? (
        <div className="text-center py-16 text-neutral-400">Loading transactions...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600">
          <p className="text-neutral-500 dark:text-neutral-400 text-lg">No transactions found</p>
          <p className="text-neutral-400 text-sm mt-1">
            {search ? 'Try a different search' : 'Transactions will appear here when clients pay'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(t => (
            <div
              key={t.id}
              className="flex items-center gap-3 p-4 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
            >
              <div className={`w-2 h-2 rounded-full flex-shrink-0 ${STATUS_DOT[t.status] || STATUS_DOT.pending}`} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-neutral-900 dark:text-neutral-100 truncate">
                    {t.clients?.name || 'Unknown Client'}
                  </p>
                  <p className="font-semibold text-neutral-900 dark:text-neutral-100 flex-shrink-0">
                    {formatCurrency(Number(t.amount))}
                  </p>
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">{maskPhone(t.phone_number)}</span>
                  <span className="text-neutral-300 dark:text-neutral-600">·</span>
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    {new Date(t.created_at).toLocaleDateString('en-KE', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                {t.mpesa_receipt_number && (
                  <p className="text-xs text-neutral-400 mt-0.5 font-mono">{t.mpesa_receipt_number}</p>
                )}
              </div>
              <span className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex-shrink-0 ${STATUS_STYLES[t.status] || STATUS_STYLES.pending}`}>
                {t.status.toUpperCase()}
              </span>
            </div>
          ))}
        </div>
      )}
    </EpixPage>
  );
};

export default TransactionsPage;

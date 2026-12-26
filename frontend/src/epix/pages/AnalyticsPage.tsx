import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { EpixPage, EpixStatCard } from '../components/EpixPage';
import { epixAnalytics } from '../lib/api';
import {
  Users, Images, Wallet, CalendarCheck, Smartphone, Send,
  TrendingUp, Clock, ArrowUpRight, Film, BellRing, MessageSquare,
} from 'lucide-react';

type OverviewStats = {
  totalClients: number;
  totalGalleries: number;
  paidGalleries: number;
  unpaidGalleries: number;
  totalRevenue: number;
  monthRevenue: number;
  smsCredits: number;
  pendingBookings: number;
  confirmedBookings: number;
};

type RecentGallery = {
  id: string;
  name: string;
  is_paid: boolean;
  price: number | null;
  created_at: string;
  access_code: string | null;
  client_name: string;
};

type RecentClient = {
  id: string;
  name: string;
  phone: string | null;
  created_at: string;
};

const formatCurrency = (amount: number) => `KES ${amount.toLocaleString()}`;

const AnalyticsPage: React.FC = () => {
  const navigate = useNavigate();
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [recentGalleries, setRecentGalleries] = useState<RecentGallery[]>([]);
  const [recentClients, setRecentClients] = useState<RecentClient[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [overview, recent] = await Promise.all([
        epixAnalytics.overview(),
        epixAnalytics.recent(),
      ]);
      setStats(overview?.stats || null);
      setRecentGalleries(recent?.galleries || []);
      setRecentClients(recent?.clients || []);
    } catch { /* empty */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const quickActions = [
    { label: 'Upload Gallery', icon: <Images className="w-4 h-4" />, to: '/epix/analytics', badge: undefined },
    { label: 'Add Client', icon: <Users className="w-4 h-4" />, to: '/epix/clients', badge: undefined },
    { label: 'Pending Pay', icon: <Wallet className="w-4 h-4" />, to: '/epix/transactions', badge: stats?.unpaidGalleries },
    { label: "Today's Shoots", icon: <CalendarCheck className="w-4 h-4" />, to: '/epix/bookings', badge: stats?.pendingBookings },
    { label: 'Send Notification', icon: <BellRing className="w-4 h-4" />, to: '/epix/notifications', badge: undefined },
    { label: 'BTS & Posts', icon: <Film className="w-4 h-4" />, to: '/epix/bts', badge: undefined },
  ];

  if (loading) {
    return (
      <EpixPage title="Analytics" subtitle="Revenue, clients, galleries and business insights">
        <div className="flex items-center justify-center h-64 text-neutral-400">Loading dashboard...</div>
      </EpixPage>
    );
  }

  return (
    <EpixPage
      title={`${greeting} ðŸ‘‹`}
      subtitle="Here's what's happening in your business today"
    >
      {/* Revenue hero */}
      <div className="rounded-xl border border-accent-dark/20 bg-gradient-to-br from-accent-dark/5 to-transparent p-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
          Total Business Revenue
        </p>
        <p className="mt-2 text-4xl font-black tracking-tight text-accent-dark">
          {formatCurrency(stats?.totalRevenue ?? 0)}
        </p>
        <div className="mt-4 h-px bg-neutral-200 dark:bg-neutral-700" />
        <div className="mt-4 flex gap-8">
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">This Month</p>
            <p className="mt-0.5 text-xl font-bold text-green-600 dark:text-green-400">
              +{formatCurrency(stats?.monthRevenue ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">Unpaid Galleries</p>
            <p className="mt-0.5 text-xl font-bold text-amber-600 dark:text-amber-400">
              {stats?.unpaidGalleries ?? 0}
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">SMS Credits</p>
            <p className="mt-0.5 text-xl font-bold text-purple-600 dark:text-purple-400">
              {stats?.smsCredits ?? 0}
            </p>
          </div>
        </div>
      </div>

      {/* Quick actions */}
      <div>
        <p className="mb-3 text-xs font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
          Quick Actions
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {quickActions.map((a) => (
            <button
              key={a.label}
              onClick={() => navigate(a.to)}
              className="group flex items-center gap-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-3.5 text-left transition-colors hover:border-accent-dark/40 hover:bg-neutral-50 dark:hover:bg-neutral-800/60"
            >
              <span className="relative flex h-9 w-9 items-center justify-center rounded-lg bg-accent-dark/10 text-accent-dark">
                {a.icon}
                {a.badge !== undefined && a.badge > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-dark px-1 text-[10px] font-bold text-white">
                    {a.badge}
                  </span>
                )}
              </span>
              <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                {a.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Stat cards */}
      <div>
        <p className="mb-3 text-xs font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
          Analytics Overview
        </p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <EpixStatCard label="Total Clients" value={stats?.totalClients ?? 0} icon={<Users className="w-4 h-4" />} accent />
          <EpixStatCard
            label="Galleries"
            value={stats?.totalGalleries ?? 0}
            icon={<Images className="w-4 h-4" />}
          />
          <EpixStatCard
            label="Total Revenue"
            value={formatCurrency(stats?.totalRevenue ?? 0)}
            icon={<TrendingUp className="w-4 h-4" />}
          />
          <EpixStatCard
            label="This Month"
            value={formatCurrency(stats?.monthRevenue ?? 0)}
            icon={<TrendingUp className="w-4 h-4" />}
          />
          <EpixStatCard
            label="Pending Pay"
            value={stats?.unpaidGalleries ?? 0}
            icon={<Clock className="w-4 h-4" />}
          />
          <EpixStatCard
            label="SMS Credits"
            value={stats?.smsCredits ?? 0}
            icon={<Smartphone className="w-4 h-4" />}
          />
          <EpixStatCard
            label="Pending Bookings"
            value={stats?.pendingBookings ?? 0}
            icon={<CalendarCheck className="w-4 h-4" />}
          />
          <EpixStatCard
            label="Confirmed Shoots"
            value={stats?.confirmedBookings ?? 0}
            icon={<CalendarCheck className="w-4 h-4" />}
          />
        </div>
      </div>

      {/* Recent galleries */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
            Recent Galleries
          </p>
          <button
            onClick={() => navigate('/epix/clients')}
            className="text-xs font-bold text-accent-dark hover:underline"
          >
            View all â†’
          </button>
        </div>
        <div className="overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900">
          {recentGalleries.length === 0 ? (
            <div className="p-10 text-center text-sm text-neutral-500 dark:text-neutral-400">
              No galleries yet. Upload your first gallery to get started.
            </div>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-700">
                  {['Gallery', 'Client', 'Access Code', 'Status', 'Created'].map((h) => (
                    <th
                      key={h}
                      className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-400"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {recentGalleries.map((g) => (
                  <tr
                    key={g.id}
                    className="border-b border-neutral-100 last:border-0 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
                  >
                    <td className="px-4 py-3 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      {g.name}
                    </td>
                    <td className="px-4 py-3 text-sm text-neutral-500 dark:text-neutral-400">
                      {g.client_name}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-sm font-bold tracking-wider text-accent-dark">
                        {g.access_code || 'â€”'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                          g.is_paid
                            ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                        }`}
                      >
                        {g.is_paid ? 'Paid' : 'Unpaid'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-400">
                      {new Date(g.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Recent clients */}
      {recentClients.length > 0 && (
        <div>
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500">
              Recent Clients
            </p>
            <button
              onClick={() => navigate('/epix/clients')}
              className="text-xs font-bold text-accent-dark hover:underline"
            >
              View all â†’
            </button>
          </div>
          <div className="space-y-2">
            {recentClients.map((c) => (
              <button
                key={c.id}
                onClick={() => navigate('/epix/clients')}
                className="flex w-full items-center gap-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-3.5 text-left transition-colors hover:border-accent-dark/40 hover:bg-neutral-50 dark:hover:bg-neutral-800/60"
              >
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border border-accent-dark/20 bg-accent-dark/10 text-sm font-bold text-accent-dark">
                  {c.name.charAt(0).toUpperCase()}
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-bold text-neutral-900 dark:text-neutral-100">
                    {c.name}
                  </span>
                  <span className="block text-xs text-neutral-500 dark:text-neutral-400">
                    {c.phone || 'No phone'}
                  </span>
                </span>
                <span className="text-xs text-neutral-400">
                  {new Date(c.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}
                </span>
                <ArrowUpRight className="h-4 w-4 text-neutral-300 dark:text-neutral-600" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Support nudge */}
      <button
        onClick={() => navigate('/epix/support')}
        className="flex w-full items-center gap-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 text-left transition-colors hover:border-accent-dark/40"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-dark/10 text-accent-dark">
          <MessageSquare className="w-4 h-4" />
        </span>
        <span className="flex-1">
          <span className="block text-sm font-semibold text-neutral-800 dark:text-neutral-200">
            Need help? Chat with our team
          </span>
          <span className="block text-xs text-neutral-500 dark:text-neutral-400">
            Support is online â€” typically replies within minutes
          </span>
        </span>
        <Send className="h-4 w-4 text-neutral-400" />
      </button>
    </EpixPage>
  );
};

export default AnalyticsPage;

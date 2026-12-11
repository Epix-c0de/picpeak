import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet } from 'react-router-dom';
import axios from 'axios';
import { getEpixSupabase } from '../lib/supabase';
import { epixAuth } from '../lib/api';

type EpixUser = {
  id: string;
  email?: string;
  role: 'admin' | 'super_admin';
};

const navigation = [
  ['Analytics', '/epix/analytics'],
  ['Bookings', '/epix/bookings'],
  ['Packages', '/epix/packages'],
  ['Clients', '/epix/clients'],
  ['Transactions', '/epix/transactions'],
  ['Reviews', '/epix/reviews'],
  ['BTS & Posts', '/epix/bts'],
  ['Social', '/epix/social'],
  ['Inbox', '/epix/inbox'],
  ['Notifications', '/epix/notifications'],
  ['Support', '/epix/support'],
  ['Branding', '/epix/settings/branding'],
  ['Watermark', '/epix/settings/watermark'],
  ['Receipt', '/epix/settings/receipt'],
  ['Payment', '/epix/settings/payment'],
  ['SMS credits', '/epix/settings/sms-credits'],
  ['USSD', '/epix/settings/ussd'],
  ['Delivery', '/epix/settings/delivery'],
  ['Security', '/epix/settings/security'],
  ['Storage', '/epix/settings/storage'],
] as const;

function EpixLayout({ user }: { user: EpixUser }) {
  const [signOutError, setSignOutError] = useState('');

  const signOut = async () => {
    const { error } = await getEpixSupabase().auth.signOut();
    if (error) {
      setSignOutError(error.message);
      return;
    }
    window.location.assign('/epix/login');
  };

  return (
    <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <header className="border-b border-neutral-200 bg-white px-5 py-4 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-4">
          <Link to="/epix/analytics" className="text-lg font-bold">Epix Visuals</Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-neutral-500">{user.email || user.role}</span>
            <button type="button" onClick={signOut} className="rounded border px-3 py-1.5">
              Sign out
            </button>
          </div>
        </div>
        {signOutError && <p role="alert" className="mt-2 text-sm text-red-600">{signOutError}</p>}
      </header>
      <div className="mx-auto grid max-w-screen-2xl gap-6 p-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Epix navigation" className="flex gap-2 overflow-x-auto lg:flex-col">
          {navigation.map(([label, to]) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-2 text-sm ${
                isActive
                  ? 'bg-accent-dark text-white'
                  : 'text-neutral-600 hover:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-800'
              }`}
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <main className="min-w-0"><Outlet /></main>
      </div>
    </div>
  );
}

export default function EpixAuthGate() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'unauthenticated' | 'forbidden' | 'error'>('loading');
  const [user, setUser] = useState<EpixUser | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  const validateSession = useCallback(async () => {
    setStatus('loading');
    setErrorMessage('');
    try {
      const supabase = getEpixSupabase();
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      if (!data.session) {
        setStatus('unauthenticated');
        return;
      }

      const result = await epixAuth.session();
      setUser(result.user);
      setStatus('ready');
    } catch (error) {
      const statusCode = axios.isAxiosError(error) ? error.response?.status : undefined;
      if (statusCode === 401) {
        await getEpixSupabase().auth.signOut();
        setStatus('unauthenticated');
      } else if (statusCode === 403) {
        setStatus('forbidden');
      } else {
        setErrorMessage(error instanceof Error ? error.message : 'Unable to verify your session.');
        setStatus('error');
      }
    }
  }, []);

  useEffect(() => {
    void validateSession();
  }, [validateSession]);

  if (status === 'unauthenticated') return <Navigate to="/epix/login" replace />;
  if (status === 'loading') return <div className="p-8 text-center">Verifying Supabase session…</div>;
  if (status === 'forbidden') {
    return <main className="p-8 text-center" role="alert">This Supabase account is not authorized for Epix admin access.</main>;
  }
  if (status === 'error') {
    return (
      <main className="mx-auto max-w-xl p-8 text-center">
        <p role="alert">{errorMessage}</p>
        <button type="button" onClick={() => void validateSession()} className="mt-4 rounded border px-4 py-2">
          Try again
        </button>
      </main>
    );
  }
  if (!user) return <Navigate to="/epix/login" replace />;
  return <EpixLayout user={user} />;
}

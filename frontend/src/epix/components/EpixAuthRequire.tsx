/**
 * Epix auth requirement wrapper — use INSIDE AdminLayout so Epix settings
 * pages render within PicPeak's single navigation instead of redirecting
 * to Epix's standalone dashboard layout.
 *
 * Checks the Epix Supabase session; if authenticated renders <Outlet />,
 * otherwise redirects to /epix/login. Does NOT render its own header/nav —
 * that's AdminLayout's job (one nav for the whole app).
 */

import { Navigate, Outlet } from 'react-router-dom';
import { useEffect, useState } from 'react';
import axios from 'axios';
import { getEpixSupabase } from '../lib/supabase';
import { epixAuth } from '../lib/api';

type EpixUser = {
  id: string;
  email?: string;
  role: 'admin' | 'super_admin';
};

export default function EpixAuthRequire() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'unauthenticated' | 'forbidden' | 'error'>('loading');
  const [user, setUser] = useState<EpixUser | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const supabase = getEpixSupabase();
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!data.session) {
          if (mounted) setStatus('unauthenticated');
          return;
        }
        const result = await epixAuth.session();
        if (mounted) {
          setUser(result.user);
          setStatus('ready');
        }
      } catch (error) {
        const statusCode = axios.isAxiosError(error) ? error.response?.status : undefined;
        if (mounted) {
          if (statusCode === 401) setStatus('unauthenticated');
          else if (statusCode === 403) setStatus('forbidden');
          else setStatus('error');
        }
      }
    })();
    return () => { mounted = false; };
  }, []);

  if (status === 'loading') return null;
  if (status === 'unauthenticated') return <Navigate to="/epix/login" replace />;
  if (status === 'forbidden') {
    return <main className="p-8 text-center" role="alert">This Supabase account is not authorized for Epix admin access.</main>;
  }
  if (status === 'error') return null;
  if (!user) return <Navigate to="/epix/login" replace />;
  return <Outlet />;
}

/**
 * Epix auth requirement wrapper — rendered INSIDE AdminLayout so these pages
 * share PicPeak's single admin session and single navigation. The request
 * carries the PicPeak admin cookie; no second sign-in.
 */

import { Outlet } from 'react-router-dom';
import { useEffect, useState } from 'react';
import axios from 'axios';
import { epixAuth } from '../lib/api';

type EpixUser = {
  id: string;
  email?: string;
  role: 'admin' | 'super_admin';
};

export default function EpixAuthRequire() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'forbidden' | 'error'>('loading');
  const [, setUser] = useState<EpixUser | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const result = await epixAuth.session();
        if (!mounted) return;
        setUser(result.user);
        setStatus('ready');
      } catch (error) {
        if (!mounted) return;
        const statusCode = axios.isAxiosError(error) ? error.response?.status : undefined;
        setStatus(statusCode === 403 || statusCode === 401 ? 'forbidden' : 'error');
      }
    })();
    return () => { mounted = false; };
  }, []);

  if (status === 'loading') return null;
  if (status === 'forbidden') {
    return (
      <main className="p-8 text-center" role="alert">
        This admin account is not linked to a photographer profile.
      </main>
    );
  }
  if (status === 'error') return <Outlet />;
  return <Outlet />;
}

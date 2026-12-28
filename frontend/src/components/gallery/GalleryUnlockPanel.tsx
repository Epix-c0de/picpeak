import React, { useEffect, useState } from 'react';
import { Lock, Phone, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '../../config/api';

type UnlockStatus = {
  state: 'free' | 'unpaid' | 'pending' | 'paid';
  price_amount: number | null;
  currency: string;
  pending: boolean;
  last_attempt?: { status?: string; result_desc?: string | null; phone_masked?: string | null } | null;
};

export function GalleryUnlockPanel({ slug, priceAmount, currency, photoCount, initialState }: {
  slug: string;
  priceAmount: number | null;
  currency: string;
  photoCount: number;
  initialState: 'unpaid' | 'pending';
}) {
  const [status, setStatus] = useState<UnlockStatus>({ state: initialState, price_amount: priceAmount, currency, pending: initialState === 'pending' });
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const locked = status.state === 'unpaid' || status.state === 'pending';

  async function refresh() {
    try {
      const res = await api.get(`/public/galleries/${encodeURIComponent(slug)}/unlock/status`);
      if (res.data) setStatus(res.data);
      if (res.data?.state === 'paid') window.location.reload();
    } catch {
      // keep current state
    }
  }

  useEffect(() => { void refresh(); }, [slug]);
  useEffect(() => {
    if (!locked) return;
    const t = setInterval(() => { void refresh(); }, status.state === 'pending' ? 5000 : 15000);
    return () => clearInterval(t);
  }, [slug, locked, status.state]);

  async function pay() {
    setBusy(true); setErr(null); setMsg(null);
    try {
      const res = await api.post(`/public/galleries/${encodeURIComponent(slug)}/unlock`, { phone });
      const data = res.data || {};
      setMsg(data.message || 'M-Pesa prompt sent. Enter your PIN on your phone.');
      await refresh();
    } catch (e: any) {
      setErr(e?.response?.data?.error || e?.message || 'Could not start payment');
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!locked) return null;

  return (
    <div className="mx-auto mb-4 max-w-xl rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-50">
      <div className="flex items-start gap-3">
        <Lock className="mt-0.5 h-5 w-5 text-amber-300" />
        <div className="flex-1">
          <div className="font-semibold text-amber-100">Gallery locked</div>
          <div className="mt-1 text-amber-100/90">
            Previews are available. Pay to unlock full-resolution originals and downloads.
          </div>
          <div className="mt-2 text-amber-100/90">
            Price: <span className="font-semibold">{currency} {priceAmount ?? '—'}</span>
            {photoCount ? <span className="ml-3">Photos: <span className="font-semibold">{photoCount}</span></span> : null}
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Phone className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-amber-200/70" />
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="M-Pesa number (07xx / 2547xx)"
                className="w-full rounded-md border border-amber-400/30 bg-black/20 py-2 pl-9 pr-3 text-white placeholder:text-amber-100/40 outline-none focus:border-amber-300"
                disabled={busy || status.state === 'pending'}
              />
            </div>
            <button
              onClick={pay}
              disabled={busy || !phone.trim() || status.state === 'pending'}
              className="inline-flex items-center justify-center rounded-md bg-amber-400 px-4 py-2 font-medium text-black disabled:opacity-50"
            >
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {status.state === 'pending' ? 'Payment pending…' : 'Pay with M-Pesa'}
            </button>
          </div>

          {status.state === 'pending' && (
            <div className="mt-2 flex items-center gap-2 text-amber-100/90">
              <Loader2 className="h-4 w-4 animate-spin" />
              Waiting for M-Pesa confirmation. Enter your PIN on your phone.
            </div>
          )}
          {msg && <div className="mt-2 flex items-center gap-2 text-green-200"><CheckCircle2 className="h-4 w-4" />{msg}</div>}
          {err && <div className="mt-2 flex items-center gap-2 text-red-200"><AlertCircle className="h-4 w-4" />{err}</div>}
          {status.last_attempt?.result_desc && status.state !== 'paid' && (
            <div className="mt-2 text-amber-100/70">Last update: {status.last_attempt.result_desc}</div>
          )}
        </div>
      </div>
    </div>
  );
}

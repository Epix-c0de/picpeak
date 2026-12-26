import React, { useState, useEffect, useCallback } from 'react';
import { EpixPage, EpixCard, EpixField, EpixToggle } from '../../components/EpixPage';
import { epixSettings } from '../../lib/api';
import { Save, Check, Smartphone, ShieldCheck } from 'lucide-react';

type Payment = {
  id: string;
  shortcode: string | null;
  till_number: string | null;
  business_name: string | null;
  is_active: boolean | null;
};

const PaymentGatewayPage: React.FC = () => {
  const [form, setForm] = useState({
    business_name: '',
    shortcode: '',
    till_number: '',
    paybill_number: '',
    account_number: '',
  });
  const [secrets, setSecrets] = useState({
    consumer_key: '',
    consumer_secret: '',
    passkey: '',
  });
  const [isActive, setIsActive] = useState(true);
  const [hasRecord, setHasRecord] = useState(false);
  const [hasCredentials, setHasCredentials] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await epixSettings.payment.get();
      const p: Payment | null = res?.payment || null;
      if (p) {
        setHasRecord(true);
        setForm({
          business_name: p.business_name || '',
          shortcode: p.shortcode || '',
          till_number: p.till_number || '',
          paybill_number: (p as any).paybill_number || '',
          account_number: (p as any).account_number || '',
        });
        setIsActive(p.is_active ?? true);
        setHasCredentials(!!(p as any).has_credentials);
      }
    } catch { /* empty */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      const payload: Record<string, unknown> = {
        business_name: form.business_name,
        shortcode: form.shortcode,
        till_number: form.till_number,
        paybill_number: form.paybill_number,
        account_number: form.account_number,
        is_active: isActive,
      };
      // Secrets are write-only: only send what the operator actually typed.
      if (secrets.consumer_key) payload.consumer_key = secrets.consumer_key;
      if (secrets.consumer_secret) payload.consumer_secret = secrets.consumer_secret;
      if (secrets.passkey) payload.passkey = secrets.passkey;

      await epixSettings.payment.update(payload);
      setSecrets({ consumer_key: '', consumer_secret: '', passkey: '' });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to save payment settings');
    }
    setSaving(false);
  };

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const setSecret = (k: keyof typeof secrets) => (v: string) => setSecrets((s) => ({ ...s, [k]: v }));

  if (loading) {
    return (
      <EpixPage title="Payment Gateway" subtitle="M-Pesa configuration for client payments">
        <div className="py-16 text-center text-neutral-400">Loading payment settings...</div>
      </EpixPage>
    );
  }

  return (
    <EpixPage
      title="Payment Gateway"
      subtitle="M-Pesa configuration for client payments"
      actions={
        <button
          onClick={save}
          disabled={saving}
          className="flex items-center gap-1.5 rounded-lg bg-accent-dark px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
          {saving ? 'Saving...' : saved ? 'Saved' : 'Save Changes'}
        </button>
      }
    >
      {error && (
        <p className="rounded-lg bg-red-50 dark:bg-red-900/20 px-4 py-3 text-sm text-red-600 dark:text-red-400">{error}</p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-4">
          <EpixCard title="Status">
            <EpixToggle
              label="Accept M-Pesa payments"
              description="When off, clients can't pay through your till/paybill"
              checked={isActive}
              onChange={setIsActive}
            />
            {!hasRecord && (
              <p className="mt-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
                No gateway configured yet â€” fill in your till or paybill below and save.
              </p>
            )}
          </EpixCard>

          <EpixCard title="M-Pesa Details" description="Daraja till or paybill your clients pay into">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <EpixField label="Business Name" value={form.business_name} onChange={set('business_name')} placeholder="Your Studio" />
              <EpixField label="Shortcode" value={form.shortcode} onChange={set('shortcode')} placeholder="e.g. 174379" />
              <EpixField label="Till Number" value={form.till_number} onChange={set('till_number')} placeholder="e.g. 123456" />
              <EpixField label="Paybill Number" value={form.paybill_number} onChange={set('paybill_number')} placeholder="e.g. 4075981" />
              <EpixField label="Account Number" value={form.account_number} onChange={set('account_number')} hint="Default account for STK pushes" />
            </div>
          </EpixCard>

          <EpixCard
            title="API Credentials"
            description="Daraja app keys â€” stored encrypted, never displayed back"
          >
            {hasCredentials && (
              <p className="mb-3 flex items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-xs text-green-700 dark:bg-green-900/20 dark:text-green-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                Credentials are saved. Leave the fields blank to keep them unchanged.
              </p>
            )}
            <div className="space-y-3">
              <EpixField
                label="Consumer Key"
                value={secrets.consumer_key}
                onChange={setSecret('consumer_key')}
                type="password"
                placeholder="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢ (leave blank to keep current)"
              />
              <EpixField
                label="Consumer Secret"
                value={secrets.consumer_secret}
                onChange={setSecret('consumer_secret')}
                type="password"
                placeholder="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢ (leave blank to keep current)"
              />
              <EpixField
                label="Passkey"
                value={secrets.passkey}
                onChange={setSecret('passkey')}
                type="password"
                placeholder="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢ (leave blank to keep current)"
              />
              <p className="flex items-start gap-1.5 text-[11px] text-neutral-400">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                Credentials are write-only: saving replaces the stored value, and they are never
                returned by the API.
              </p>
            </div>
          </EpixCard>
        </div>

        {/* Info panel */}
        <div className="lg:sticky lg:top-6 h-fit space-y-4">
          <EpixCard title="How clients pay">
            <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-300">
              <div className="flex gap-3">
                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-accent-dark/10 text-accent-dark">
                  <Smartphone className="w-4 h-4" />
                </span>
                <p>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">STK Push</span> â€” the
                  client enters their M-Pesa PIN on their phone when checking out a paid gallery or package.
                </p>
              </div>
              <div className="flex gap-3">
                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-accent-dark/10 text-accent-dark">
                  <ShieldCheck className="w-4 h-4" />
                </span>
                <p>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">Confirmed server-side</span> â€” a
                  gallery is only marked paid after Safaricom's callback verifies the payment.
                </p>
              </div>
            </div>
          </EpixCard>

          <EpixCard title="Live Status">
            <div className="flex items-center gap-3">
              <span className={`h-2.5 w-2.5 rounded-full ${isActive ? 'bg-green-500' : 'bg-neutral-400'}`} />
              <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                Payments are <span className={isActive ? 'text-green-600 dark:text-green-400' : 'text-neutral-500'}>
                  {isActive ? 'ENABLED' : 'DISABLED'}
                </span>
              </p>
            </div>
            <div className="mt-3 space-y-1.5 text-xs text-neutral-500 dark:text-neutral-400">
              <p>Till: <span className="font-mono font-semibold">{form.till_number || 'â€”'}</span></p>
              <p>Paybill: <span className="font-mono font-semibold">{form.paybill_number || 'â€”'}</span></p>
              <p>Business: <span className="font-semibold">{form.business_name || 'â€”'}</span></p>
            </div>
          </EpixCard>
        </div>
      </div>
    </EpixPage>
  );
};

export default PaymentGatewayPage;

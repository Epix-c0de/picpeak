import React, { useState, useEffect, useCallback } from 'react';
import { EpixPage, EpixCard, EpixField, EpixToggle } from '../../components/EpixPage';
import { epixSettings } from '../../lib/api';
import { Save, Check, QrCode } from 'lucide-react';

type Template = 'standard' | 'minimal' | 'detailed' | 'branded';

const TEMPLATES: { id: Template; label: string; description: string }[] = [
  { id: 'standard', label: 'Standard', description: 'Clean and professional layout' },
  { id: 'minimal', label: 'Minimal', description: 'Simple and concise' },
  { id: 'detailed', label: 'Detailed', description: 'Includes all information' },
  { id: 'branded', label: 'Branded', description: 'Full brand experience' },
];

const PRESET_COLORS = [
  '#d4af37', '#b8860b', '#daa520', '#ffd700',
  '#1a1a1a', '#2d2d2d', '#4a4a4a', '#666666',
  '#22c55e', '#3b82f6', '#ef4444', '#a855f7',
];

const SAMPLE_AMOUNT = 35000;

const ReceiptPage: React.FC = () => {
  const [form, setForm] = useState({
    business_name: 'Epix Visuals',
    business_tagline: '',
    logo_url: '',
    phone: '',
    email: '',
    address: '',
    website: '',
    till_number: '',
    paybill_number: '',
    business_short_code: '',
    footer_text: '',
    terms_and_conditions: '',
  });
  const [template, setTemplate] = useState<Template>('standard');
  const [primaryColor, setPrimaryColor] = useState('#d4af37');
  const [secondaryColor, setSecondaryColor] = useState('#1a1a1a');
  const [showQr, setShowQr] = useState(true);
  const [showLogo, setShowLogo] = useState(true);
  const [showTax, setShowTax] = useState(false);
  const [taxPercent, setTaxPercent] = useState(16);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await epixSettings.receipt.get();
      const r = res?.receipt;
      if (r) {
        setForm({
          business_name: r.business_name || 'Epix Visuals',
          business_tagline: r.business_tagline || '',
          logo_url: r.logo_url || '',
          phone: r.phone || '',
          email: r.email || '',
          address: r.address || '',
          website: r.website || '',
          till_number: r.till_number || '',
          paybill_number: r.paybill_number || '',
          business_short_code: r.business_short_code || '',
          footer_text: r.footer_text || '',
          terms_and_conditions: r.terms_and_conditions || '',
        });
        setTemplate((r.template as Template) || 'standard');
        setPrimaryColor(r.primary_color || '#d4af37');
        setSecondaryColor(r.secondary_color || '#1a1a1a');
        setShowQr(r.show_qr_code ?? true);
        setShowLogo(r.show_logo ?? true);
        setShowTax(r.show_tax ?? false);
        setTaxPercent(r.tax_percent ?? 16);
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
      await epixSettings.receipt.update({
        ...form,
        template,
        primary_color: primaryColor,
        secondary_color: secondaryColor,
        show_qr_code: showQr,
        show_logo: showLogo,
        show_tax: showTax,
        tax_percent: taxPercent,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to save receipt settings');
    }
    setSaving(false);
  };

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const tax = showTax ? Math.round(SAMPLE_AMOUNT * taxPercent) / 100 : 0;
  const total = SAMPLE_AMOUNT + tax;

  if (loading) {
    return (
      <EpixPage title="Receipt" subtitle="Configure how client receipts look">
        <div className="py-16 text-center text-neutral-400">Loading receipt settings...</div>
      </EpixPage>
    );
  }

  const detailed = template === 'detailed' || template === 'branded';

  return (
    <EpixPage
      title="Receipt"
      subtitle="Configure how client receipts look"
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
          {/* Template */}
          <EpixCard title="Receipt Template">
            <div className="grid grid-cols-2 gap-2">
              {TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTemplate(t.id)}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    template === t.id
                      ? 'border-accent-dark bg-accent-dark/10'
                      : 'border-neutral-200 dark:border-neutral-700 hover:border-accent-dark/40'
                  }`}
                >
                  <p className={`text-sm font-semibold ${template === t.id ? 'text-accent-dark' : 'text-neutral-800 dark:text-neutral-200'}`}>
                    {t.label}
                  </p>
                  <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">{t.description}</p>
                </button>
              ))}
            </div>
          </EpixCard>

          {/* Colors */}
          <EpixCard title="Colors" description="Pick from the palette or match your brand">
            <div className="space-y-3">
              <div>
                <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-neutral-400">Primary Color</p>
                <div className="flex flex-wrap gap-2">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c}
                      onClick={() => setPrimaryColor(c)}
                      className={`h-8 w-8 rounded-full border-2 transition-transform ${
                        primaryColor === c ? 'border-accent-dark scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-neutral-400">Secondary Color</p>
                <div className="flex flex-wrap gap-2">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c}
                      onClick={() => setSecondaryColor(c)}
                      className={`h-8 w-8 rounded-full border-2 transition-transform ${
                        secondaryColor === c ? 'border-accent-dark scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                </div>
              </div>
            </div>
          </EpixCard>

          {/* Business details */}
          <EpixCard title="Business Details">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <EpixField label="Business Name" value={form.business_name} onChange={set('business_name')} />
              <EpixField label="Tagline" value={form.business_tagline} onChange={set('business_tagline')} placeholder="Professional Photography" />
              <EpixField label="Phone" value={form.phone} onChange={set('phone')} placeholder="+254..." />
              <EpixField label="Email" value={form.email} onChange={set('email')} type="email" />
              <EpixField label="Address" value={form.address} onChange={set('address')} />
              <EpixField label="Website" value={form.website} onChange={set('website')} />
              <EpixField label="Till Number" value={form.till_number} onChange={set('till_number')} />
              <EpixField label="Paybill Number" value={form.paybill_number} onChange={set('paybill_number')} />
              <EpixField label="Business Short Code" value={form.business_short_code} onChange={set('business_short_code')} />
              <EpixField label="Logo URL" value={form.logo_url} onChange={set('logo_url')} placeholder="https://.../logo.png" />
            </div>
          </EpixCard>

          {/* Options */}
          <EpixCard title="Options">
            <div className="space-y-4">
              <EpixToggle
                label="Show QR code"
                description="Include a payment QR code on receipts"
                checked={showQr}
                onChange={setShowQr}
              />
              <EpixToggle
                label="Show logo"
                description="Include your brand logo at the top"
                checked={showLogo}
                onChange={setShowLogo}
              />
              <EpixToggle
                label="Show tax"
                description="Add tax line to receipts"
                checked={showTax}
                onChange={setShowTax}
              />
              {showTax && (
                <div className="flex items-center gap-3 pl-1">
                  <label className="text-sm text-neutral-600 dark:text-neutral-300">Tax rate:</label>
                  <input
                    type="number" min={0} max={100} value={taxPercent}
                    onChange={(e) => setTaxPercent(Number(e.target.value))}
                    className="w-20 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-2.5 py-1.5 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                  />
                  <span className="text-sm text-neutral-500">%</span>
                </div>
              )}
              <EpixField label="Footer Text" value={form.footer_text} onChange={set('footer_text')} placeholder="Thank you for your business!" />
              <EpixField label="Terms & Conditions" value={form.terms_and_conditions} onChange={set('terms_and_conditions')} placeholder="Displayed at the bottom of the receipt" />
            </div>
          </EpixCard>
        </div>

        {/* Live preview */}
        <div className="lg:sticky lg:top-6 h-fit">
          <EpixCard title="Live Preview" description="Sample receipt — KES 35,000 booking">
            <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 overflow-hidden">
              {/* Header */}
              <div
                className="p-4 text-center"
                style={{ backgroundColor: template === 'minimal' ? 'transparent' : secondaryColor }}
              >
                {showLogo && (
                  <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-white/10">
                    {form.logo_url ? (
                      <img src={form.logo_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="text-sm font-black" style={{ color: primaryColor }}>
                        {(form.business_name || 'E').charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                )}
                <p
                  className={`font-bold ${template === 'minimal' ? 'text-neutral-900 dark:text-neutral-100' : 'text-white'}`}
                  style={template === 'minimal' ? { color: primaryColor } : undefined}
                >
                  {form.business_name || 'Epix Visuals'}
                </p>
                {template !== 'minimal' && form.business_tagline && (
                  <p className="text-xs text-white/70">{form.business_tagline}</p>
                )}
                {template === 'branded' && (
                  <p className="mt-1 text-[10px] uppercase tracking-widest text-white/50">Payment Receipt</p>
                )}
              </div>

              {/* Body */}
              <div className="p-4 space-y-2 text-sm">
                <div className="flex justify-between text-neutral-500 dark:text-neutral-400">
                  <span>Receipt #</span>
                  <span className="font-mono">RC-2026-0042</span>
                </div>
                <div className="flex justify-between text-neutral-500 dark:text-neutral-400">
                  <span>Date</span>
                  <span>{new Date().toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                </div>
                {detailed && (
                  <>
                    <div className="flex justify-between text-neutral-500 dark:text-neutral-400">
                      <span>Client</span>
                      <span>Alice Wanjiku</span>
                    </div>
                    <div className="flex justify-between text-neutral-500 dark:text-neutral-400">
                      <span>Service</span>
                      <span>Wedding Photography</span>
                    </div>
                  </>
                )}
                <div className="border-t border-dashed border-neutral-200 dark:border-neutral-600 pt-2 flex justify-between font-medium text-neutral-800 dark:text-neutral-200">
                  <span>Subtotal</span>
                  <span>KES {SAMPLE_AMOUNT.toLocaleString()}</span>
                </div>
                {showTax && (
                  <div className="flex justify-between text-neutral-500 dark:text-neutral-400">
                    <span>Tax ({taxPercent}%)</span>
                    <span>KES {tax.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-neutral-200 dark:border-neutral-600 pt-2 text-base font-black" style={{ color: primaryColor }}>
                  <span>Total</span>
                  <span>KES {total.toLocaleString()}</span>
                </div>
                {showQr && (
                  <div className="flex justify-center pt-2">
                    <div className="flex h-20 w-20 items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-600 bg-neutral-100 dark:bg-neutral-700">
                      <QrCode className="w-12 h-12 text-neutral-400" />
                    </div>
                  </div>
                )}
                {(detailed || form.terms_and_conditions) && form.terms_and_conditions && (
                  <p className="pt-2 text-[10px] leading-relaxed text-neutral-400">{form.terms_and_conditions}</p>
                )}
                {form.footer_text && (
                  <p className="pt-1 text-center text-xs italic text-neutral-500 dark:text-neutral-400">{form.footer_text}</p>
                )}
                {(form.till_number || form.paybill_number) && (
                  <p className="text-center text-[11px] text-neutral-400">
                    M-Pesa: {form.paybill_number || form.till_number}
                    {form.business_short_code ? ` · A/C ${form.business_short_code}` : ''}
                  </p>
                )}
              </div>
            </div>
          </EpixCard>
        </div>
      </div>
    </EpixPage>
  );
};

export default ReceiptPage;

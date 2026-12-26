import React, { useState, useEffect, useCallback } from 'react';
import { EpixPage, EpixCard, EpixField, EpixToggle } from '../../components/EpixPage';
import { epixSettings } from '../../lib/api';
import { Save, Check } from 'lucide-react';

type Branding = {
  brand_name: string | null;
  tagline: string | null;
  logo_url: string | null;
  app_display_name: string | null;
  watermark_text: string | null;
  embed_client_name: boolean | null;
  embed_gallery_code: boolean | null;
  block_screenshots: boolean | null;
};

const BrandingPage: React.FC = () => {
  const [form, setForm] = useState({
    brand_name: '',
    tagline: '',
    logo_url: '',
    app_display_name: '',
    watermark_text: '',
  });
  const [toggles, setToggles] = useState({
    embed_client_name: false,
    embed_gallery_code: false,
    block_screenshots: false,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await epixSettings.branding.get();
      const b: Branding | null = res?.branding || null;
      if (b) {
        setForm({
          brand_name: b.brand_name || '',
          tagline: b.tagline || '',
          logo_url: b.logo_url || '',
          app_display_name: b.app_display_name || '',
          watermark_text: b.watermark_text || '',
        });
        setToggles({
          embed_client_name: !!b.embed_client_name,
          embed_gallery_code: !!b.embed_gallery_code,
          block_screenshots: !!b.block_screenshots,
        });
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
      await epixSettings.branding.update({ ...form, ...toggles });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to save branding');
    }
    setSaving(false);
  };

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  if (loading) {
    return (
      <EpixPage title="Branding" subtitle="Your brand identity across galleries and apps">
        <div className="py-16 text-center text-neutral-400">Loading branding...</div>
      </EpixPage>
    );
  }

  return (
    <EpixPage
      title="Branding"
      subtitle="Your brand identity across galleries and apps"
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
        {/* Form */}
        <div className="space-y-4">
          <EpixCard title="Brand Identity" description="Shown to clients on galleries and receipts">
            <div className="space-y-3">
              <EpixField label="Brand Name" value={form.brand_name} onChange={set('brand_name')} placeholder="Your Studio" />
              <EpixField label="Tagline" value={form.tagline} onChange={set('tagline')} placeholder="Professional Photography" />
              <EpixField
                label="Logo URL"
                value={form.logo_url}
                onChange={set('logo_url')}
                placeholder="https://.../logo.png"
                hint="Absolute URL to your logo image"
              />
            </div>
          </EpixCard>

          <EpixCard title="App Appearance" description="Branding on the mobile apps">
            <div className="space-y-3">
              <EpixField label="App Display Name" value={form.app_display_name} onChange={set('app_display_name')} placeholder="Your Studio" />
              <EpixField label="Default Watermark Text" value={form.watermark_text} onChange={set('watermark_text')} placeholder="Â© Your Studio" />
            </div>
          </EpixCard>

          <EpixCard title="Privacy & Protection">
            <div className="space-y-4">
              <EpixToggle
                label="Embed client name"
                description="Watermark delivered photos with the client's name"
                checked={toggles.embed_client_name}
                onChange={(v) => setToggles((t) => ({ ...t, embed_client_name: v }))}
              />
              <EpixToggle
                label="Embed gallery code"
                description="Stamp the gallery access code into delivered media"
                checked={toggles.embed_gallery_code}
                onChange={(v) => setToggles((t) => ({ ...t, embed_gallery_code: v }))}
              />
              <EpixToggle
                label="Block screenshots"
                description="Ask the client app to discourage screenshots in gallery view"
                checked={toggles.block_screenshots}
                onChange={(v) => setToggles((t) => ({ ...t, block_screenshots: v }))}
              />
            </div>
          </EpixCard>
        </div>

        {/* Live preview */}
        <div className="lg:sticky lg:top-6 h-fit">
          <EpixCard title="Live Preview" description="How clients see your brand">
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 p-6 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border border-accent-dark/20 bg-white dark:bg-neutral-900">
                {form.logo_url ? (
                  <img src={form.logo_url} alt="Logo" className="h-full w-full object-cover" />
                ) : (
                  <span className="text-xl font-black text-accent-dark">
                    {(form.brand_name || 'E').charAt(0).toUpperCase()}
                  </span>
                )}
              </div>
              <p className="mt-3 text-lg font-bold text-neutral-900 dark:text-neutral-100">
                {form.brand_name || 'Your Brand Name'}
              </p>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                {form.tagline || 'Your tagline here'}
              </p>
              <div className="mt-4 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600 p-4">
                <p className="text-xs uppercase tracking-wider text-neutral-400">Gallery watermark</p>
                <p className="mt-1.5 text-sm italic text-neutral-600 dark:text-neutral-300">
                  {form.watermark_text || 'Â© Your Brand'}
                </p>
              </div>
              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                {toggles.embed_client_name && (
                  <span className="rounded-md bg-accent-dark/10 px-2 py-0.5 text-[11px] font-semibold text-accent-dark">Client name embed</span>
                )}
                {toggles.embed_gallery_code && (
                  <span className="rounded-md bg-accent-dark/10 px-2 py-0.5 text-[11px] font-semibold text-accent-dark">Gallery code embed</span>
                )}
                {toggles.block_screenshots && (
                  <span className="rounded-md bg-accent-dark/10 px-2 py-0.5 text-[11px] font-semibold text-accent-dark">Screenshot blocking</span>
                )}
              </div>
            </div>
            <p className="mt-3 text-center text-[11px] text-neutral-400">
              App display name: <span className="font-semibold">{form.app_display_name || form.brand_name || 'â€”'}</span>
            </p>
          </EpixCard>
        </div>
      </div>
    </EpixPage>
  );
};

export default BrandingPage;

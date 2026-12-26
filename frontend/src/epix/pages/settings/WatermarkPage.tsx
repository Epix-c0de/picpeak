import React, { useState, useEffect, useCallback } from 'react';
import { EpixPage, EpixCard, EpixField } from '../../components/EpixPage';
import { epixSettings } from '../../lib/api';
import { Save, Check, Image } from 'lucide-react';

type Position = 'center' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'tile';

const PRESETS: Record<string, { label: string; opacity: number; rotation: number; position: Position }> = {
  center: { label: 'Center', opacity: 30, rotation: 45, position: 'center' },
  'top-left': { label: 'Top Left', opacity: 25, rotation: 0, position: 'top-left' },
  'top-right': { label: 'Top Right', opacity: 25, rotation: 0, position: 'top-right' },
  'bottom-left': { label: 'Bottom Left', opacity: 25, rotation: 0, position: 'bottom-left' },
  'bottom-right': { label: 'Bottom Right', opacity: 25, rotation: 0, position: 'bottom-right' },
  tile: { label: 'Tile', opacity: 15, rotation: 45, position: 'tile' },
};

const POSITIONS: Position[] = ['center', 'top-left', 'top-right', 'bottom-left', 'bottom-right', 'tile'];

const positionClass = (p: Position) => {
  switch (p) {
    case 'top-left': return 'top-3 left-3';
    case 'top-right': return 'top-3 right-3';
    case 'bottom-left': return 'bottom-3 left-3';
    case 'bottom-right': return 'bottom-3 right-3';
    default: return 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2';
  }
};

const WatermarkPage: React.FC = () => {
  const [text, setText] = useState('Â© Your Studio');
  const [preset, setPreset] = useState<string>('center');
  const [opacity, setOpacity] = useState(30);
  const [rotation, setRotation] = useState(45);
  const [position, setPosition] = useState<Position>('center');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await epixSettings.watermark.get();
      const w = res?.watermark;
      if (w) {
        setText(w.watermark_text || 'Â© Your Studio');
        setOpacity(w.watermark_opacity ?? 30);
        setRotation(w.watermark_rotation ?? 45);
        setPosition((w.watermark_position as Position) || 'center');
      }
    } catch { /* empty */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const applyPreset = (key: string) => {
    const p = PRESETS[key];
    if (!p) return;
    setPreset(key);
    setOpacity(p.opacity);
    setRotation(p.rotation);
    setPosition(p.position);
  };

  const save = async () => {
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      await epixSettings.watermark.update({
        watermark_text: text,
        watermark_opacity: opacity,
        watermark_rotation: rotation,
        watermark_position: position,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to save watermark');
    }
    setSaving(false);
  };

  if (loading) {
    return (
      <EpixPage title="Watermark" subtitle="Protect your delivered photos">
        <div className="py-16 text-center text-neutral-400">Loading watermark settings...</div>
      </EpixPage>
    );
  }

  const watermark = (
    <span
      className={`pointer-events-none absolute select-none whitespace-nowrap font-bold text-white drop-shadow ${
        position === 'tile' ? '' : positionClass(position)
      }`}
      style={{ opacity: opacity / 100, transform: `rotate(${rotation}deg)` }}
    >
      {text || 'Â© Your Studio'}
    </span>
  );

  return (
    <EpixPage
      title="Watermark"
      subtitle="Protect your delivered photos with a custom watermark"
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
          {/* Presets */}
          <EpixCard title="Quick Presets" description="One click applies opacity, rotation and position">
            <div className="grid grid-cols-3 gap-2">
              {Object.entries(PRESETS).map(([key, p]) => (
                <button
                  key={key}
                  onClick={() => applyPreset(key)}
                  className={`rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                    preset === key
                      ? 'border-accent-dark bg-accent-dark/10 text-accent-dark'
                      : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-accent-dark/40'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </EpixCard>

          {/* Controls */}
          <EpixCard title="Customize">
            <div className="space-y-4">
              <EpixField label="Watermark Text" value={text} onChange={setText} placeholder="Â© Your Studio" />

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-neutral-400">Opacity</label>
                  <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">{opacity}%</span>
                </div>
                <input
                  type="range" min={5} max={100} value={opacity}
                  onChange={(e) => { setOpacity(Number(e.target.value)); setPreset(''); }}
                  className="w-full accent-[var(--accent-dark,#1a1a1a)]"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-neutral-400">Rotation</label>
                  <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">{rotation}Â°</span>
                </div>
                <input
                  type="range" min={0} max={360} value={rotation}
                  onChange={(e) => { setRotation(Number(e.target.value)); setPreset(''); }}
                  className="w-full accent-[var(--accent-dark,#1a1a1a)]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-400">Position</label>
                <div className="grid grid-cols-3 gap-2">
                  {POSITIONS.map((p) => (
                    <button
                      key={p}
                      onClick={() => { setPosition(p); setPreset(''); }}
                      className={`rounded-lg border px-2 py-2 text-xs font-medium capitalize transition-colors ${
                        position === p
                          ? 'border-accent-dark bg-accent-dark/10 text-accent-dark'
                          : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-accent-dark/40'
                      }`}
                    >
                      {p.replace('-', ' ')}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </EpixCard>
        </div>

        {/* Live preview */}
        <div className="lg:sticky lg:top-6 h-fit">
          <EpixCard title="Live Preview" description="How the watermark sits on a delivered photo">
            <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-gradient-to-br from-neutral-300 to-neutral-500 dark:from-neutral-700 dark:to-neutral-800">
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/70">
                <Image className="w-8 h-8" />
                <span className="text-xs">Sample photo</span>
              </div>
              {position === 'tile' ? (
                <div className="absolute inset-0 flex flex-wrap content-around justify-around gap-6 p-4">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <span
                      key={i}
                      className="select-none whitespace-nowrap text-sm font-bold text-white drop-shadow"
                      style={{ opacity: opacity / 100, transform: `rotate(${rotation}deg)` }}
                    >
                      {text || 'Â© Your Studio'}
                    </span>
                  ))}
                </div>
              ) : (
                watermark
              )}
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px] text-neutral-500 dark:text-neutral-400">
              <div className="rounded-lg bg-neutral-100 dark:bg-neutral-800 py-2">
                <p className="font-bold text-neutral-800 dark:text-neutral-200">{opacity}%</p>opacity
              </div>
              <div className="rounded-lg bg-neutral-100 dark:bg-neutral-800 py-2">
                <p className="font-bold text-neutral-800 dark:text-neutral-200">{rotation}Â°</p>rotation
              </div>
              <div className="rounded-lg bg-neutral-100 dark:bg-neutral-800 py-2">
                <p className="font-bold capitalize text-neutral-800 dark:text-neutral-200">{position.replace('-', ' ')}</p>position
              </div>
            </div>
          </EpixCard>
        </div>
      </div>
    </EpixPage>
  );
};

export default WatermarkPage;

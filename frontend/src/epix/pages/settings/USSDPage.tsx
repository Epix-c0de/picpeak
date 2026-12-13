import React, { useState, useEffect, useCallback } from 'react';
import { EpixPage, EpixCard, EpixToggle } from '../../components/EpixPage';
import { epixSettings } from '../../lib/api';
import { Phone, Lock, Info, CheckCircle2 } from 'lucide-react';

const USSDPage: React.FC = () => {
  const [managed, setManaged] = useState<boolean | null>(null);
  const [message, setMessage] = useState('');
  const [dial, setDial] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      await epixSettings.ussd.get();
      // A 200 would mean the platform has handed USSD control to this account.
      setManaged(true);
    } catch (e: any) {
      const status = e?.response?.status;
      if (status === 403) {
        setManaged(false);
        setMessage(e?.response?.data?.error || 'USSD is platform-managed.');
      } else {
        setManaged(false);
        setMessage('USSD status unavailable right now.');
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return (
      <EpixPage title="USSD" subtitle="Dial-in ordering via HostPinnacle">
        <div className="py-16 text-center text-neutral-400">Checking USSD status...</div>
      </EpixPage>
    );
  }

  return (
    <EpixPage title="USSD" subtitle="Dial-in ordering via HostPinnacle">
      {/* Status banner */}
      {managed === false ? (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-900/20">
          <Lock className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              USSD is managed by the Epix platform team
            </p>
            <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
              {message}
            </p>
            <p className="mt-2 text-xs text-amber-600 dark:text-amber-500">
              Need USSD enabled for your studio? Contact support from the Support page and the
              platform team will configure your HostPinnacle shortcode.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3 rounded-lg border border-green-200 bg-green-50 p-4 dark:border-green-800 dark:bg-green-900/20">
          <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-green-600 dark:text-green-400" />
          <div>
            <p className="text-sm font-semibold text-green-800 dark:text-green-300">USSD is configured</p>
            <p className="mt-1 text-sm text-green-700 dark:text-green-400">
              Your shortcode is active and managed from this page.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Config */}
        <div className="space-y-4">
          <EpixCard
            title="HostPinnacle Configuration"
            description="Shortcode, prefix and enable state"
          >
            <div className="space-y-4">
              <EpixToggle
                label="Enable USSD menu"
                description={managed === false ? 'Controlled by the platform team' : 'Serve the ordering menu on your shortcode'}
                checked={managed === true}
                onChange={() => { /* platform-managed */ }}
                disabled={managed !== true}
              />
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-400">
                  Shortcode
                </label>
                <input
                  disabled
                  value={managed === true ? '' : 'Set by platform team'}
                  onChange={() => { /* read-only when platform-managed */ }}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 px-3.5 py-2.5 text-sm text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-400">
                  Service code
                </label>
                <input
                  disabled
                  value={managed === true ? '' : '*384*123# (example)'}
                  onChange={() => { /* read-only when platform-managed */ }}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 px-3.5 py-2.5 text-sm text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400"
                />
              </div>
            </div>
          </EpixCard>

          <EpixCard title="Test Dial" description="Preview what clients see when they dial the code">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Phone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  value={dial}
                  onChange={(e) => setDial(e.target.value)}
                  placeholder="Enter a phone number to test"
                  disabled={managed !== true}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white px-9 py-2.5 text-sm text-neutral-900 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-accent-dark disabled:bg-neutral-50 disabled:text-neutral-400 dark:bg-neutral-800 dark:text-neutral-100 dark:disabled:bg-neutral-800/50"
                />
              </div>
              <button
                disabled={managed !== true || !dial.trim()}
                className="rounded-lg bg-accent-dark px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                Send Test
              </button>
            </div>
            {managed !== true && (
              <p className="mt-2 text-[11px] text-neutral-400">
                Testing unlocks once the platform team activates your shortcode.
              </p>
            )}
          </EpixCard>
        </div>

        {/* Info */}
        <div className="space-y-4">
          <EpixCard title="How USSD works for your studio">
            <ul className="space-y-3 text-sm text-neutral-600 dark:text-neutral-300">
              <li className="flex gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-accent-dark" />
                Clients dial the shortcode (no internet or app needed) and pick a package from the menu.
              </li>
              <li className="flex gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-accent-dark" />
                An M-Pesa STK push collects payment, then the booking lands in your Bookings page.
              </li>
              <li className="flex gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-accent-dark" />
                Works on every phone — ideal for clients outside smartphone reach.
              </li>
            </ul>
          </EpixCard>

          <EpixCard title="Platform-managed credentials">
            <div className="flex items-start gap-2.5 text-sm text-neutral-600 dark:text-neutral-300">
              <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-accent-dark" />
              <p>
                HostPinnacle API keys and shortcodes are held by the platform team so credentials
                never live on photographer accounts. Support can enable, change or pause your USSD
                menu on request.
              </p>
            </div>
          </EpixCard>
        </div>
      </div>
    </EpixPage>
  );
};

export default USSDPage;

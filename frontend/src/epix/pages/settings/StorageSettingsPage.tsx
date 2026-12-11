import React, { useState, useEffect, useCallback } from 'react';
import { EpixPage } from '../../components/EpixPage';
import { epixStorage } from '../../lib/api';
import {
  HardDrive,
  Cloud,
  Save,
  TestTube,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Loader2,
  Eye,
  EyeOff,
  Info,
} from 'lucide-react';

type StorageConfig = {
  storage_backend: 'local' | 'b2';
  b2_application_key_id?: string;
  b2_application_key_masked?: string;
  b2_bucket_name?: string;
  b2_bucket_id?: string;
  b2_endpoint?: string;
  b2_region?: string;
};

type TestResult = {
  success: boolean;
  message?: string;
  error?: string;
  buckets?: string[];
  bucketFound?: boolean;
};

const StorageSettingsPage: React.FC = () => {
  const [config, setConfig] = useState<StorageConfig>({ storage_backend: 'local' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [toast, setToast] = useState('');
  const [showKey, setShowKey] = useState(false);

  // Form fields (controlled inputs)
  const [keyId, setKeyId] = useState('');
  const [keyValue, setKeyValue] = useState('');
  const [bucketName, setBucketName] = useState('');
  const [bucketId, setBucketId] = useState('');
  const [endpoint, setEndpoint] = useState('https://api.backblazeb2.com');
  const [region, setRegion] = useState('us-west-002');
  const [keyTouched, setKeyTouched] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const loadConfig = useCallback(async () => {
    try {
      const data = (await epixStorage.get()) as { storage?: StorageConfig };
      const s: StorageConfig = data.storage ?? { storage_backend: 'local' };
      setConfig(s);
      setKeyId(s.b2_application_key_id || '');
      setBucketName(s.b2_bucket_name || '');
      setBucketId(s.b2_bucket_id || '');
      setEndpoint(s.b2_endpoint || 'https://api.backblazeb2.com');
      setRegion(s.b2_region || 'us-west-002');
      setKeyTouched(false);
      setKeyValue('');
    } catch {
      showToast('Failed to load storage settings');
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadConfig(); }, [loadConfig]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload: Record<string, string> = {
        storage_backend: config.storage_backend,
        b2_application_key_id: keyId,
        b2_bucket_name: bucketName,
        b2_bucket_id: bucketId,
        b2_endpoint: endpoint,
        b2_region: region,
      };
      // Only send the key if the user typed a new one (not the masked placeholder)
      if (keyTouched && keyValue) {
        payload.b2_application_key = keyValue;
      }
      await epixStorage.update(payload);
      showToast('Storage settings saved!');
      loadConfig();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Save failed';
      showToast(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const payload: Record<string, string> = {};
      if (keyId) payload.b2_application_key_id = keyId;
      if (keyTouched && keyValue) payload.b2_application_key = keyValue;
      if (bucketName) payload.b2_bucket_name = bucketName;
      if (endpoint) payload.b2_endpoint = endpoint;

      const data = (await epixStorage.test(payload)) as TestResult;
      setTestResult(data);
    } catch (err: unknown) {
      const data = (err as { response?: { data?: TestResult } })?.response?.data;
      setTestResult(data || { success: false, error: 'Request failed' });
    } finally {
      setTesting(false);
    }
  };

  const isB2 = config.storage_backend === 'b2';

  if (loading) {
    return (
      <EpixPage title="Storage Settings" subtitle="Configure where photos and videos are stored">
        <div className="text-center py-16 text-neutral-400">Loading...</div>
      </EpixPage>
    );
  }

  return (
    <EpixPage
      title="Storage Settings"
      subtitle="Configure where photos and videos are stored"
      actions={
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-accent-dark text-white hover:opacity-90 disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      }
    >
      {toast && (
        <div className="fixed top-6 right-6 z-50 px-5 py-3 rounded-lg text-sm font-medium bg-white dark:bg-neutral-800 border border-accent-dark/30 text-accent-dark shadow-lg">
          {toast}
        </div>
      )}

      {/* Backend selector */}
      <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-6">
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-1">
          Storage Backend
        </h2>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">
          Choose where uploaded photos and videos are stored.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Local disk option */}
          <button
            onClick={() => setConfig({ ...config, storage_backend: 'local' })}
            className={`p-5 rounded-lg border-2 text-left transition-all ${
              !isB2
                ? 'border-accent-dark bg-accent-dark/5'
                : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600'
            }`}
          >
            <div className="flex items-center gap-3 mb-2">
              <div className={`p-2 rounded-lg ${!isB2 ? 'bg-accent-dark/10 text-accent-dark' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400'}`}>
                <HardDrive className="w-5 h-5" />
              </div>
              <div>
                <p className="font-semibold text-neutral-900 dark:text-neutral-100">Local Disk</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">Testing only</p>
              </div>
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Files stored on the server's local disk. Good for development and testing.
              <span className="block mt-1 text-amber-600 dark:text-amber-400 font-medium">
                ⚠ Not recommended for production
              </span>
            </p>
          </button>

          {/* B2 option */}
          <button
            onClick={() => setConfig({ ...config, storage_backend: 'b2' })}
            className={`p-5 rounded-lg border-2 text-left transition-all ${
              isB2
                ? 'border-accent-dark bg-accent-dark/5'
                : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600'
            }`}
          >
            <div className="flex items-center gap-3 mb-2">
              <div className={`p-2 rounded-lg ${isB2 ? 'bg-accent-dark/10 text-accent-dark' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400'}`}>
                <Cloud className="w-5 h-5" />
              </div>
              <div>
                <p className="font-semibold text-neutral-900 dark:text-neutral-100">Backblaze B2</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">Production</p>
              </div>
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Files uploaded directly from browser to B2 cloud storage.
              Scales to unlimited storage with pay-per-use pricing.
            </p>
          </button>
        </div>
      </div>

      {/* Local disk info */}
      {!isB2 && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-amber-800 dark:text-amber-300">Local Disk Mode</p>
              <p className="text-sm text-amber-700 dark:text-amber-400 mt-1">
                Files are stored on the server's local filesystem. This is fine for testing
                but will consume server disk space and doesn't scale. Switch to Backblaze B2
                for production use.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* B2 configuration form */}
      {isB2 && (
        <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                Backblaze B2 Credentials
              </h2>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                Find these in your B2 Cloud Storage console → App Keys
              </p>
            </div>
            <button
              onClick={handleTest}
              disabled={testing || !keyId}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-50"
            >
              {testing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <TestTube className="w-4 h-4" />
              )}
              {testing ? 'Testing...' : 'Test Connection'}
            </button>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Application Key ID *
                </label>
                <input
                  value={keyId}
                  onChange={(e) => setKeyId(e.target.value)}
                  placeholder="001234567890abcdef000000"
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm font-mono text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Application Key *
                  {config.b2_application_key_masked && !keyTouched && (
                    <span className="text-neutral-400 font-normal ml-2">
                      (stored: {config.b2_application_key_masked})
                    </span>
                  )}
                </label>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={keyValue}
                    onChange={(e) => { setKeyValue(e.target.value); setKeyTouched(true); }}
                    placeholder={keyTouched ? 'Enter new key' : '••••••••••••••••'}
                    className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 pr-10 text-sm font-mono text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey(!showKey)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300"
                  >
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Bucket Name *
                </label>
                <input
                  value={bucketName}
                  onChange={(e) => setBucketName(e.target.value)}
                  placeholder="epix-photos"
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm font-mono text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Bucket ID <span className="text-neutral-400 font-normal">(optional)</span>
                </label>
                <input
                  value={bucketId}
                  onChange={(e) => setBucketId(e.target.value)}
                  placeholder="4a5b6c7d8e9f0a1b2c3d4e5f"
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm font-mono text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  API Endpoint
                </label>
                <input
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value)}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm font-mono text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Region
                </label>
                <input
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  placeholder="us-west-002"
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-sm font-mono text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                />
              </div>
            </div>
          </div>

          {/* Test result */}
          {testResult && (
            <div
              className={`mt-4 p-4 rounded-lg border ${
                testResult.success
                  ? 'border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20'
                  : 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20'
              }`}
            >
              <div className="flex items-start gap-3">
                {testResult.success ? (
                  <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400 flex-shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
                )}
                <div>
                  <p
                    className={`font-medium ${
                      testResult.success
                        ? 'text-green-800 dark:text-green-300'
                        : 'text-red-800 dark:text-red-300'
                    }`}
                  >
                    {testResult.success ? 'Connection Successful' : 'Connection Failed'}
                  </p>
                  <p
                    className={`text-sm mt-1 ${
                      testResult.success
                        ? 'text-green-700 dark:text-green-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {testResult.message || testResult.error}
                  </p>
                  {testResult.buckets && testResult.buckets.length > 0 && (
                    <div className="mt-2">
                      <p className="text-xs font-medium text-green-700 dark:text-green-400">
                        Available buckets:
                      </p>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {testResult.buckets.map((b) => (
                          <span
                            key={b}
                            className={`px-2 py-0.5 rounded text-xs font-mono ${
                              b === bucketName
                                ? 'bg-green-200 dark:bg-green-800 text-green-800 dark:text-green-200'
                                : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                            }`}
                          >
                            {b}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Info box */}
      <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50 p-5">
        <div className="flex items-start gap-3">
          <Info className="w-5 h-5 text-neutral-400 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-neutral-600 dark:text-neutral-400">
            <p className="font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              How uploads work
            </p>
            <ul className="space-y-1 list-disc list-inside">
              <li>
                <strong>Local Disk:</strong> Files are uploaded through the PicPeak server
                and stored on its filesystem.
              </li>
              <li>
                <strong>Backblaze B2:</strong> Files go directly from the photographer's
                browser to B2 storage using signed URLs. The server never touches the files,
                so it handles any amount of concurrent uploads.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </EpixPage>
  );
};

export default StorageSettingsPage;

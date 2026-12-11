/**
 * Epix Storage Settings routes.
 * Super-admin only: configures direct-to-bucket upload backend.
 *
 * Backends:
 *   - 'local'  → files go to PicPeak's local disk (testing only)
 *   - 'b2'     → Backblaze B2 presigned URLs (production)
 *
 * Tables: platform_settings (key/value store)
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// Storage config keys stored in platform_settings
const STORAGE_KEYS = [
  'storage_backend',
  'b2_application_key_id',
  'b2_application_key',
  'b2_bucket_name',
  'b2_bucket_id',
  'b2_endpoint',
  'b2_region',
];

// GET /api/epix/settings/storage — load storage config
// Never returns the full application key — only a masked hint.
router.get('/', async (req, res) => {
  try {
    const keyList = STORAGE_KEYS.join(',');
    const { data, error } = await supabase.select(
      'platform_settings',
      `select=key,value&key=in.(${keyList})`
    );
    if (error) return res.status(502).json({ error });

    const config = {};
    (data || []).forEach((r) => { config[r.key] = r.value; });

    // Mask the secret: show last 4 chars only
    if (config.b2_application_key) {
      const key = config.b2_application_key;
      config.b2_application_key_masked = key.length > 4
        ? '••••••••' + key.slice(-4)
        : '••••';
      delete config.b2_application_key;
    }

    // Default to local if not set
    if (!config.storage_backend) config.storage_backend = 'local';

    res.json({ storage: config });
  } catch (err) {
    logger.error('[epix] storage settings get error:', err);
    res.status(500).json({ error: 'Failed to load storage settings' });
  }
});

// PUT /api/epix/settings/storage — save storage config
// Body: { storage_backend, b2_application_key_id, b2_application_key, b2_bucket_name, ... }
// b2_application_key can be omitted to keep the existing stored value.
router.put('/', async (req, res) => {
  try {
    const body = req.body;
    const entries = [];

    // Validate backend
    if (body.storage_backend) {
      if (!['local', 'b2'].includes(body.storage_backend)) {
        return res.status(400).json({ error: 'storage_backend must be "local" or "b2"' });
      }
      entries.push({ key: 'storage_backend', value: body.storage_backend });
    }

    // B2 fields
    const b2Fields = {
      b2_application_key_id: body.b2_application_key_id,
      b2_application_key: body.b2_application_key, // only if provided (not masked)
      b2_bucket_name: body.b2_bucket_name,
      b2_bucket_id: body.b2_bucket_id,
      b2_endpoint: body.b2_endpoint,
      b2_region: body.b2_region,
    };

    for (const [key, value] of Object.entries(b2Fields)) {
      if (value !== undefined && value !== null) {
        entries.push({ key, value: String(value) });
      }
    }

    if (entries.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    // Upsert into platform_settings
    for (const entry of entries) {
      const { error } = await supabase.restFetch(
        supabase.restUrl('platform_settings', `key=eq.${entry.key}`),
        {
          method: 'PATCH',
          headers: { Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify(entry),
        }
      );
      // If PATCH with merge-duplicates doesn't upsert, try insert
      if (error) {
        await supabase.insert('platform_settings', entry);
      }
    }

    logger.info('[epix] storage settings updated by admin', req.epixAdminId);
    res.json({ success: true, updated: entries.map((e) => e.key) });
  } catch (err) {
    logger.error('[epix] storage settings put error:', err);
    res.status(500).json({ error: 'Failed to save storage settings' });
  }
});

// POST /api/epix/settings/storage/test — test B2 connection
// Body: { b2_application_key_id, b2_application_key, b2_bucket_name, b2_endpoint? }
// Or omit body to test with stored credentials.
router.post('/test', async (req, res) => {
  try {
    let { b2_application_key_id, b2_application_key, b2_bucket_name, b2_endpoint } = req.body;

    // If no credentials in body, load from stored settings
    if (!b2_application_key_id || !b2_application_key) {
      const { data } = await supabase.select(
        'platform_settings',
        "select=key,value&key=in.(b2_application_key_id,b2_application_key,b2_bucket_name,b2_endpoint)"
      );
      const stored = {};
      (data || []).forEach((r) => { stored[r.key] = r.value; });
      b2_application_key_id = b2_application_key_id || stored.b2_application_key_id;
      b2_application_key = b2_application_key || stored.b2_application_key;
      b2_bucket_name = b2_bucket_name || stored.b2_bucket_name;
      b2_endpoint = b2_endpoint || stored.b2_endpoint;
    }

    if (!b2_application_key_id || !b2_application_key) {
      return res.status(400).json({ success: false, error: 'B2 credentials not provided' });
    }

    const endpoint = b2_endpoint || 'https://api.backblazeb2.com';

    // Step 1: Authorize account
    const authResp = await fetch(`${endpoint}/b2api/v2/b2_authorize_account`, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${b2_application_key_id}:${b2_application_key}`).toString('base64')}`,
      },
    });

    if (!authResp.ok) {
      const body = await authResp.json().catch(() => ({}));
      return res.status(502).json({
        success: false,
        error: `B2 auth failed: ${body.message || authResp.statusText}`,
      });
    }

    const auth = await authResp.json();

    // Step 2: List buckets (verifies key permissions)
    const bucketResp = await fetch(`${auth.apiEndpoint}/b2api/v2/b2_list_buckets`, {
      method: 'POST',
      headers: {
        Authorization: auth.authorizationToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ accountId: auth.accountId }),
    });

    if (!bucketResp.ok) {
      const body = await bucketResp.json().catch(() => ({}));
      return res.status(502).json({
        success: false,
        error: `B2 list buckets failed: ${body.message || bucketResp.statusText}`,
      });
    }

    const buckets = await bucketResp.json();
    const bucketNames = (buckets.buckets || []).map((b) => b.bucketName);
    const bucketFound = !b2_bucket_name || bucketNames.includes(b2_bucket_name);

    res.json({
      success: true,
      accountId: auth.accountId,
      buckets: bucketNames,
      bucketFound,
      message: bucketFound
        ? `Connected! ${bucketNames.length} bucket(s) visible.`
        : `Connected, but bucket "${b2_bucket_name}" not found. Available: ${bucketNames.join(', ')}`,
    });
  } catch (err) {
    logger.error('[epix] storage test error:', err);
    res.status(500).json({ success: false, error: 'Connection test failed: ' + err.message });
  }
});

module.exports = router;

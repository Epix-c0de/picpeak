/**
 * Epix Storage routes — thin compatibility layer over the main-DB storage
 * quota service (`src/services/storageQuota.js`).
 *
 * Object storage itself is configured through environment variables
 * (STORAGE_BACKEND / STORAGE_S3_* — Cloudflare R2 or any S3-compatible
 * bucket). Secrets never leave the server: the config endpoint only reports
 * whether keys are set, never their values.
 *
 * Photographer:
 *   GET  /plan                  own quota/tier/usage (delegates to quota)
 *
 * Superadmin only (403 otherwise):
 *   GET  /                      sanitized storage backend config
 *   PUT  /                      405 — env-managed, never written from here
 *   POST /test                  backend connectivity check
 *   GET  /admin/overview        quota overview (legacy-compatible shape)
 *   POST /admin/assign          { admin_id, tier_id } -> allocate_tier
 *   POST /admin/tiers           create/update a plan (legacy field names accepted)
 *   DELETE /admin/tiers/:id     retire/delete a plan
 */
const express = require('express');
const router = express.Router();
const logger = require('../../utils/logger');
const { db } = require('../../database/db');
const quota = require('../../services/storageQuota');

const MB = 1024 * 1024;

// ── Helpers ────────────────────────────────────────────────────────────────

function requireSuperAdmin(req, res) {
  if (req.epixUser?.role !== 'super_admin') {
    res.status(403).json({ error: 'Super admin access required', code: 'FORBIDDEN' });
    return false;
  }
  return true;
}

function isUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function storageBackendName() {
  const raw = String(process.env.STORAGE_BACKEND || 'local').trim().toLowerCase();
  return raw === 's3' ? 's3' : 'local';
}

function sanitizedStorageConfig() {
  const backend = storageBackendName();
  if (backend === 's3') {
    const bucket = process.env.STORAGE_S3_BUCKET || '';
    const region = process.env.STORAGE_S3_REGION || 'us-east-1';
    const endpoint = process.env.STORAGE_S3_ENDPOINT || '';
    const accessSet = Boolean(process.env.STORAGE_S3_ACCESS_KEY);
    const secretSet = Boolean(process.env.STORAGE_S3_SECRET_KEY);
    return {
      storage_backend: 's3',
      configured: Boolean(bucket && accessSet && secretSet),
      bucket,
      region,
      endpoint,
      prefix: process.env.STORAGE_S3_PREFIX || '',
      force_path_style: process.env.STORAGE_S3_FORCE_PATH_STYLE === 'true',
      cache_dir_set: Boolean(process.env.STORAGE_S3_CACHE_DIR),
      access_key_set: accessSet,
      secret_key_set: secretSet,
    };
  }
  return {
    storage_backend: 'local',
    configured: true,
    bucket: '',
    region: '',
    endpoint: '',
    prefix: '',
    force_path_style: false,
    cache_dir_set: false,
    access_key_set: false,
    secret_key_set: false,
  };
}

/** Resolve the PicPeak admin_users row linked to the Epix (Supabase) profile by email. */
async function resolveLinkedAdmin(req) {
  const email = String(req.epixUser?.email || '').trim().toLowerCase();
  if (!email) return null;
  return db('admin_users as a')
    .leftJoin('roles as r', 'r.id', 'a.role_id')
    .whereRaw('LOWER(a.email) = ?', [email])
    .orderBy('a.is_active', 'desc')
    .orderBy('a.id', 'asc')
    .first('a.id', 'a.username', 'a.email', 'a.is_active', 'r.name as role_name');
}

/** Accepts an integer PicPeak admin id or a legacy Supabase profile UUID (resolved via email). */
async function resolveAdminId(value) {
  if (value == null) return null;
  const raw = String(value).trim();
  if (/^\d+$/.test(raw)) {
    const id = Number(raw);
    const row = await db('admin_users').where({ id }).first('id');
    return row ? Number(row.id) : null;
  }
  if (isUuid(raw)) {
    try {
      const supabase = require('../services/supabase');
      const found = await supabase.select('user_profiles', `select=id,email&id=eq.${encodeURIComponent(raw)}&limit=1`);
      const email = found.data?.[0]?.email;
      if (!email) return null;
      const row = await db('admin_users').whereRaw('LOWER(email) = ?', [String(email).trim().toLowerCase()]).first('id');
      return row ? Number(row.id) : null;
    } catch (err) {
      logger.warn('[epix] storage: legacy admin id lookup failed', { error: err.message });
      return null;
    }
  }
  return null;
}

function legacyTier(tier) {
  return {
    id: tier.id,
    name: tier.name,
    storage_mb: Math.round(tier.quota_bytes / MB),
    price_kes: Math.round(tier.price_cents / 100),
    is_active: tier.is_active,
    display_order: tier.sort_order,
    quota_bytes: tier.quota_bytes,
    price_cents: tier.price_cents,
    currency: tier.currency,
  };
}

function legacyPlan(status) {
  const quotaBytes = Number(status.quota_bytes) || 0;
  const usedBytes = Number(status.used_bytes) || 0;
  const quotaMb = Math.round(quotaBytes / MB);
  return {
    tier_id: status.tier_id ?? null,
    tier_name: status.tier?.name || 'No plan',
    tier_price_kes: status.tier ? Math.round((status.tier.price_cents || 0) / 100) : 0,
    base_storage_mb: 0,
    extra_storage_mb: quotaMb,
    total_storage_mb: quotaMb,
    total_storage_bytes: quotaBytes,
    used_bytes: usedBytes,
    used_mb: Math.round((usedBytes / MB) * 100) / 100,
    usage_percent: status.usage_percent || 0,
    photo_count: 0,
    video_count: 0,
    gallery_count: 0,
    reserved_bytes: status.reserved_bytes || 0,
    warning: status.warning || 'none',
  };
}

function legacyPhotographer(entry) {
  const quotaBytes = Number(entry.quota_bytes) || 0;
  const usedBytes = Number(entry.used_bytes) || 0;
  const quotaMb = Math.round(quotaBytes / MB);
  return {
    admin_id: String(entry.photographer_id ?? entry.admin_id ?? ''),
    admin_name: entry.username || entry.email || 'Photographer',
    email: entry.email || '',
    role: entry.role || 'admin',
    is_suspended: entry.is_active === false,
    tier_id: entry.tier_id == null ? null : String(entry.tier_id),
    tier_name: entry.tier_name || 'No plan',
    tier_price_kes: 0,
    base_storage_mb: 0,
    extra_storage_mb: quotaMb,
    total_storage_mb: quotaMb,
    total_storage_bytes: quotaBytes,
    used_bytes: usedBytes,
    used_mb: Math.round((usedBytes / MB) * 100) / 100,
    usage_percent: entry.usage_percent || 0,
    photo_count: 0,
    video_count: 0,
    gallery_count: 0,
  };
}

// ── Backend config (superadmin only, no secrets) ───────────────────────────

router.get('/', async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  res.json({ storage: sanitizedStorageConfig() });
});

router.put('/', async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  res.status(405).json({
    error: 'Object storage is configured through server environment variables (STORAGE_BACKEND / STORAGE_S3_*).',
    code: 'STORAGE_ENV_MANAGED',
  });
});

router.post('/test', async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  const backend = storageBackendName();
  try {
    if (backend === 's3') {
      const required = ['STORAGE_S3_BUCKET', 'STORAGE_S3_ACCESS_KEY', 'STORAGE_S3_SECRET_KEY'];
      const missing = required.filter((name) => !process.env[name]);
      if (missing.length) {
        return res.json({ success: false, backend, error: `Missing environment variables: ${missing.join(', ')}` });
      }
    }
    const { getStorage, resetStorage } = require('../../services/storage');
    resetStorage();
    const storage = getStorage();
    await storage.init();
    return res.json({
      success: true,
      backend: storage.kind ? storage.kind() : backend,
      message: backend === 's3' ? 'Object storage bucket is reachable.' : 'Local storage directory is ready.',
    });
  } catch (err) {
    logger.warn('[epix] storage connectivity test failed', { error: err.message });
    return res.json({ success: false, backend, error: err.message || 'Connection test failed' });
  }
});

// ── Photographer plan ──────────────────────────────────────────────────────

router.get('/plan', async (req, res) => {
  try {
    const admin = await resolveLinkedAdmin(req);
    if (!admin) {
      return res.status(404).json({ error: 'No PicPeak photographer account is linked to this login.', code: 'PHOTOGRAPHER_NOT_LINKED' });
    }
    const status = await quota.getPhotographerStatus(admin.id);
    res.json({
      plan: legacyPlan(status),
      status,
      storage_backend: storageBackendName(),
      tiers: (status.upgrade_options || []).map(legacyTier),
    });
  } catch (err) {
    logger.error('[epix] storage plan error:', err);
    res.status(500).json({ error: 'Failed to load storage plan' });
  }
});

// ── Superadmin compatibility surface (delegates to the quota service) ──────

router.get('/admin/overview', async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  try {
    const overview = await quota.getOverview();
    const photographers = (overview.photographers || []).map(legacyPhotographer);
    const tiers = (overview.tiers || []).map(legacyTier);
    const purchases = (overview.orders || []).map((order) => ({
      id: order.id,
      admin_id: String(order.photographer_id),
      admin_name: order.photographer_username || order.photographer_email || 'Photographer',
      tier_id: order.to_tier_id == null ? null : String(order.to_tier_id),
      tier_name: order.to_tier_name || null,
      storage_mb: Math.round((Number(order.quota_delta_bytes) || 0) / MB),
      amount_kes: Math.round((Number(order.amount_cents) || 0) / 100),
      mpesa_receipt: order.provider_ref || null,
      phone_number: null,
      status: order.status,
      created_at: order.created_at,
    }));
    const totalAllocatedMb = photographers.reduce((sum, p) => sum + p.total_storage_mb, 0);
    const totalUsedBytes = photographers.reduce((sum, p) => sum + p.used_bytes, 0);
    res.json({
      photographers,
      tiers,
      purchases,
      summary: {
        photographer_count: photographers.length,
        total_allocated_mb: totalAllocatedMb,
        total_extra_mb: totalAllocatedMb,
        total_used_bytes: totalUsedBytes,
      },
      quota: overview,
    });
  } catch (err) {
    logger.error('[epix] storage overview error:', err);
    res.status(500).json({ error: 'Failed to load storage overview' });
  }
});

router.post('/admin/assign', async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  try {
    const adminId = await resolveAdminId(req.body?.admin_id);
    if (!adminId) return res.status(404).json({ error: 'Photographer not found' });
    const mode = req.body?.mode || 'set';
    if (mode === 'reset') {
      return res.status(409).json({
        error: 'Plan removal is not supported; allocate a smaller plan instead.',
        code: 'STORAGE_RESET_UNSUPPORTED',
      });
    }
    const tierRaw = req.body?.tier_id;
    const tierId = tierRaw == null ? null : Number(tierRaw);
    if (!Number.isInteger(tierId) || tierId <= 0) return res.status(400).json({ error: 'A valid tier_id is required' });
    const row = await quota.allocateTier(adminId, tierId);
    const status = await quota.getPhotographerStatus(adminId);
    logger.info(`[epix] storage tier ${mode} -> admin ${adminId} (tier ${tierId}, quota=${row?.quota_bytes})`);
    res.json({
      success: true,
      photographer: legacyPhotographer({
        photographer_id: adminId,
        username: '',
        quota_bytes: status.quota_bytes,
        used_bytes: status.used_bytes,
        usage_percent: status.usage_percent,
        tier_id: status.tier_id,
        tier_name: status.tier?.name,
      }),
    });
  } catch (err) {
    if (err instanceof quota.StorageQuotaError) {
      return res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
    }
    logger.error('[epix] storage assign error:', err);
    res.status(500).json({ error: 'Failed to assign storage tier' });
  }
});

router.post('/admin/tiers', async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  try {
    const body = req.body || {};
    const input = {};
    if (body.name !== undefined) input.name = body.name;
    if (body.quota_bytes !== undefined) input.quota_bytes = Number(body.quota_bytes);
    else if (body.storage_mb !== undefined) input.quota_bytes = Math.round(Number(body.storage_mb) * MB);
    if (body.price_cents !== undefined) input.price_cents = Number(body.price_cents);
    else if (body.price_kes !== undefined) input.price_cents = Math.round(Number(body.price_kes) * 100);
    if (body.currency !== undefined) input.currency = body.currency;
    if (body.is_active !== undefined) input.is_active = body.is_active;
    if (body.sort_order !== undefined) input.sort_order = Number(body.sort_order);
    else if (body.display_order !== undefined) input.sort_order = Number(body.display_order);

    const id = body.id === undefined || body.id === null || body.id === '' ? null : Number(body.id);
    if (body.id !== undefined && body.id !== null && body.id !== '' && !Number.isInteger(id)) {
      return res.status(400).json({ error: 'Invalid tier id' });
    }
    const tier = id ? await quota.updateTier(id, input) : await quota.createTier(input);
    res.status(id ? 200 : 201).json({ success: true, tier: legacyTier(tier) });
  } catch (err) {
    if (err instanceof quota.StorageQuotaError) {
      return res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
    }
    logger.error('[epix] storage tier save error:', err);
    res.status(500).json({ error: 'Failed to save storage tier' });
  }
});

router.delete('/admin/tiers/:id', async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid tier id' });
    const result = await quota.retireTier(id);
    res.json({ success: true, ...result });
  } catch (err) {
    if (err instanceof quota.StorageQuotaError) {
      return res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
    }
    logger.error('[epix] storage tier delete error:', err);
    res.status(500).json({ error: 'Failed to delete storage tier' });
  }
});

// ---- Storage console (superadmin) ---------------------------------------
// The console itself lives in the super-admin dashboard; these endpoints give
// it pool capacity + alert handling so no quota control stays behind the
// photographer shell.

router.get('/admin/pool', async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  try {
    res.json({ pool: await quota.poolSnapshot() });
  } catch (err) {
    logger.error('[epix] storage pool read error:', err);
    res.status(500).json({ error: 'Failed to read storage pool' });
  }
});

router.put('/admin/pool', async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  try {
    const body = req.body || {};
    let capacityBytes = null;
    if (body.capacity_bytes !== undefined && body.capacity_bytes !== null && body.capacity_bytes !== '') {
      capacityBytes = Number(body.capacity_bytes);
    } else if (body.capacity_gb !== undefined && body.capacity_gb !== null && body.capacity_gb !== '') {
      capacityBytes = Number(body.capacity_gb) * 1024 * 1024 * 1024;
    }
    if (!Number.isFinite(capacityBytes) || capacityBytes < 0) {
      return res.status(400).json({ error: 'A non-negative capacity is required' });
    }
    await quota.setPoolCapacity(Math.round(capacityBytes), req.epixUser?.id || null);
    logger.info(`[epix] storage pool capacity set to ${capacityBytes} bytes by ${req.epixUser?.email || 'superadmin'}`);
    res.json({ success: true, pool: await quota.poolSnapshot() });
  } catch (err) {
    if (err instanceof quota.StorageQuotaError) {
      return res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
    }
    logger.error('[epix] storage pool update error:', err);
    res.status(500).json({ error: 'Failed to update storage pool' });
  }
});

router.get('/admin/alerts', async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  try {
    const overview = await quota.getOverview();
    res.json({ alerts: overview.alerts || [], ready: overview.ready !== false });
  } catch (err) {
    logger.error('[epix] storage alerts read error:', err);
    res.status(500).json({ error: 'Failed to load storage alerts' });
  }
});

router.post('/admin/alerts/:id/ack', async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid alert id' });
    const result = await quota.acknowledgeAlert(id);
    res.json({ success: true, ...result });
  } catch (err) {
    if (err instanceof quota.StorageQuotaError) {
      return res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
    }
    logger.error('[epix] storage alert ack error:', err);
    res.status(500).json({ error: 'Failed to acknowledge alert' });
  }
});

router.post('/admin/reconcile', async (req, res) => {
  if (!requireSuperAdmin(req, res)) return;
  try {
    const result = await quota.reconcileUsage();
    res.json({ success: true, ...(result || {}) });
  } catch (err) {
    if (err instanceof quota.StorageQuotaError) {
      return res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
    }
    logger.error('[epix] storage reconcile error:', err);
    res.status(500).json({ error: 'Failed to reconcile usage' });
  }
});

module.exports = router;

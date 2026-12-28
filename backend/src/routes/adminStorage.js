/**
 * Storage quota API.
 *
 * Photographer (any authenticated admin):
 *   GET  /status                 own tier, used/quota, warnings, upgrade options
 *   GET  /upgrade-options        options with pool availability
 *   POST /upgrade                { tier_id } -> order + payment (Stripe or manual)
 *   GET  /orders                 own orders
 *   POST /orders/:id/cancel      cancel own unpaid order
 *
 * Superadmin only (403 otherwise):
 *   GET    /admin/overview       pool, tiers, photographers, alerts, orders
 *   PUT    /admin/pool           { capacity_bytes }
 *   POST   /admin/tiers          create or update a plan
 *   DELETE /admin/tiers/:id      retire/delete a plan
 *   POST   /admin/allocate       { photographer_id, tier_id } -> allocate_tier
 *   POST   /admin/orders/:id/confirm  { provider_ref } verified manual payment
 *   POST   /admin/orders/:id/cancel   cancel an unpaid order
 *   POST   /admin/alerts/:id/ack      acknowledge an alert
 *   POST   /admin/reconcile      recompute used_bytes from managed photos
 *
 * No storage backend credentials are ever read or returned by this router.
 */
const express = require('express');
const { db, logActivity } = require('../database/db');
const { adminAuth } = require('../middleware/auth');
const quota = require('../services/storageQuota');
const payments = require('../services/storagePayments');
const logger = require('../utils/logger');

const router = express.Router();
const { StorageQuotaError } = quota;

function sendError(res, error, fallback = 'Storage request failed') {
  if (error instanceof StorageQuotaError) {
    return res.status(error.status).json({ error: error.message, code: error.code, details: error.details || undefined });
  }
  if (error?.code === '23505' || error?.code === 'SQLITE_CONSTRAINT') {
    return res.status(409).json({ error: 'That record already exists.', code: 'STORAGE_CONFLICT' });
  }
  logger.error('Storage route failed', { error: error?.message });
  return res.status(500).json({ error: fallback });
}

function requireSuperAdmin(req, res, next) {
  if (req.admin?.roleName !== 'super_admin') {
    return res.status(403).json({ error: 'Super admin access required', code: 'FORBIDDEN' });
  }
  return next();
}

function positiveInt(value, name) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new StorageQuotaError('STORAGE_INVALID', `${name} must be a positive whole number`, 400);
  return n;
}

router.use(adminAuth);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// ── Photographer endpoints ──────────────────────────────────────────────────

router.get('/status', async (req, res) => {
  try {
    const status = await quota.getPhotographerStatus(req.admin.id);
    res.json({ ...status, orders: await quota.listOrdersForPhotographer(req.admin.id, 5) });
  } catch (error) {
    sendError(res, error, 'Failed to load storage status');
  }
});

router.get('/upgrade-options', async (req, res) => {
  try {
    const status = await quota.getPhotographerStatus(req.admin.id);
    res.json({
      tier: status.tier,
      quota_bytes: status.quota_bytes,
      used_bytes: status.used_bytes,
      warning: status.warning,
      upgrades_available: status.upgrades_available,
      upgrades_unavailable_reason: status.upgrades_unavailable_reason,
      options: status.upgrade_options || [],
      stripe_enabled: await payments.isStripeReady(),
      pool: status.pool,
    });
  } catch (error) {
    sendError(res, error, 'Failed to load upgrade options');
  }
});

router.post('/upgrade', async (req, res) => {
  try {
    const tierId = positiveInt(req.body?.tier_id, 'tier_id');
    const result = await payments.startUpgrade(req, req.admin.id, tierId);
    await logActivity('storage_upgrade_started', {
      order_id: result.order.id, tier_id: result.order.to_tier_id, provider: result.provider,
      amount_cents: result.order.amount_cents, currency: result.order.currency,
    }, null, { type: 'admin', id: req.admin.id, name: req.admin.username });
    res.status(result.provider === 'free' ? 200 : 201).json(result);
  } catch (error) {
    sendError(res, error, 'Failed to start storage upgrade');
  }
});

router.get('/orders', async (req, res) => {
  try {
    res.json({ orders: await quota.listOrdersForPhotographer(req.admin.id) });
  } catch (error) {
    sendError(res, error, 'Failed to load storage orders');
  }
});

router.post('/orders/:id/cancel', async (req, res) => {
  try {
    const order = await quota.cancelOrder(String(req.params.id), { ownerId: req.admin.id });
    res.json({ order });
  } catch (error) {
    sendError(res, error, 'Failed to cancel storage order');
  }
});

// ── Superadmin endpoints ────────────────────────────────────────────────────

router.use('/admin', requireSuperAdmin);

router.get('/admin/overview', async (req, res) => {
  try {
    res.json(await quota.getOverview());
  } catch (error) {
    sendError(res, error, 'Failed to load storage overview');
  }
});

router.put('/admin/pool', async (req, res) => {
  try {
    const body = req.body || {};
    let capacityBytes;
    if (body.capacity_bytes !== undefined) {
      capacityBytes = Number(body.capacity_bytes);
      if (!Number.isSafeInteger(capacityBytes) || capacityBytes < 0) {
        throw new StorageQuotaError('STORAGE_INVALID', 'capacity_bytes must be zero or a positive whole number of bytes', 400);
      }
    } else if (body.capacity_gb !== undefined) {
      const gb = Number(body.capacity_gb);
      if (!Number.isFinite(gb) || gb < 0) throw new StorageQuotaError('STORAGE_INVALID', 'capacity_gb must be zero or more', 400);
      capacityBytes = Math.round(gb * 1024 * 1024 * 1024);
    } else {
      throw new StorageQuotaError('STORAGE_INVALID', 'Provide capacity_bytes', 400);
    }
    await quota.setPoolCapacity(capacityBytes, req.admin.id);
    await logActivity('storage_pool_updated', { capacity_bytes: capacityBytes }, null, { type: 'admin', id: req.admin.id, name: req.admin.username });
    res.json(await quota.getOverview());
  } catch (error) {
    sendError(res, error, 'Failed to update storage pool');
  }
});

router.post('/admin/tiers', async (req, res) => {
  try {
    const body = req.body || {};
    const tier = body.id ? await quota.updateTier(body.id, body) : await quota.createTier(body);
    await logActivity('storage_tier_saved', { tier_id: tier.id, name: tier.name, quota_bytes: tier.quota_bytes, price_cents: tier.price_cents }, null,
      { type: 'admin', id: req.admin.id, name: req.admin.username });
    res.status(body.id ? 200 : 201).json({ tier });
  } catch (error) {
    sendError(res, error, 'Failed to save storage plan');
  }
});

router.delete('/admin/tiers/:id', async (req, res) => {
  try {
    const result = await quota.retireTier(req.params.id);
    res.json({ success: true, ...result });
  } catch (error) {
    sendError(res, error, 'Failed to retire storage plan');
  }
});

router.post('/admin/allocate', async (req, res) => {
  try {
    const photographerId = positiveInt(req.body?.photographer_id, 'photographer_id');
    const tierId = positiveInt(req.body?.tier_id, 'tier_id');
    const row = await quota.allocateTier(photographerId, tierId);
    await logActivity('storage_tier_allocated', { photographer_id: photographerId, tier_id: tierId, quota_bytes: row.quota_bytes }, null,
      { type: 'admin', id: req.admin.id, name: req.admin.username });
    res.json({ storage: row, status: await quota.getPhotographerStatus(photographerId) });
  } catch (error) {
    sendError(res, error, 'Failed to allocate storage plan');
  }
});

router.post('/admin/orders/:id/confirm', async (req, res) => {
  try {
    const order = await db('storage_upgrade_orders').where({ id: String(req.params.id) }).first();
    if (!order) throw new StorageQuotaError('STORAGE_ORDER_NOT_FOUND', 'Storage order not found.', 404);
    if (order.provider === 'stripe' && order.status === 'pending') {
      throw new StorageQuotaError('STORAGE_ORDER_STRIPE_PENDING', 'Stripe orders apply automatically when the payment callback arrives.', 409);
    }
    const providerRef = String(req.body?.provider_ref || order.provider_ref || '').trim();
    if (!providerRef || providerRef.length > 120) {
      throw new StorageQuotaError('STORAGE_INVALID', 'A payment reference (provider_ref) is required.', 400);
    }
    const result = await quota.applyOrderPaid(order.id, order.provider === 'stripe' ? 'stripe' : 'manual', providerRef);
    await logActivity('storage_order_confirmed', { order_id: order.id, applied: result.applied, provider_ref: providerRef }, null,
      { type: 'admin', id: req.admin.id, name: req.admin.username });
    if (!result.applied) {
      return res.status(409).json({ error: result.order?.last_error || 'Storage order could not be applied', code: result.error, order: result.order });
    }
    res.json(result);
  } catch (error) {
    sendError(res, error, 'Failed to confirm storage order');
  }
});

router.post('/admin/orders/:id/cancel', async (req, res) => {
  try {
    const order = await quota.cancelOrder(String(req.params.id), { adminId: req.admin.id });
    res.json({ order });
  } catch (error) {
    sendError(res, error, 'Failed to cancel storage order');
  }
});

router.post('/admin/alerts/:id/ack', async (req, res) => {
  try {
    res.json(await quota.acknowledgeAlert(req.params.id));
  } catch (error) {
    sendError(res, error, 'Failed to acknowledge alert');
  }
});

router.post('/admin/reconcile', async (req, res) => {
  try {
    const result = await quota.reconcileUsage();
    res.json({ ...result, overview: await quota.getOverview() });
  } catch (error) {
    sendError(res, error, 'Failed to reconcile storage usage');
  }
});

module.exports = router;
module.exports.requireSuperAdmin = requireSuperAdmin;

/**
 * Storage upgrade payment flow.
 *
 * Order lifecycle: pending -> paid -> applied (or cancelled / failed).
 * Capacity is held for pending and paid orders inside `storage_pool` checks,
 * so a payment is only started when the pool has room. `allocate_tier` runs
 * only from `applyOrderPaid`, which is reached from:
 *   - Stripe's signed webhook after the session is re-fetched as paid, or
 *   - a superadmin confirming a verified manual payment reference.
 * Duplicate callbacks are idempotent: an applied order returns as-is.
 */
const { db } = require('../database/db');
const logger = require('../utils/logger');
const { getFrontendBaseUrl } = require('../utils/frontendUrl');
const paymentSettings = require('../modules/photoSales/paymentSettings');
const { stripeClient } = require('../modules/photoSales/stripeClient');
const quota = require('./storageQuota');

const { StorageQuotaError, formatBytes } = quota;

async function stripeReady() {
  try {
    const value = await paymentSettings.credentials(db);
    const configuration = paymentSettings.configurationOf(value);
    return { ready: Boolean(configuration.checkout_configured && configuration.webhook_configured), value, configuration };
  } catch (err) {
    logger.warn('Storage upgrade: Stripe configuration unavailable', { error: err.message });
    return { ready: false };
  }
}

async function isStripeReady() {
  return (await stripeReady()).ready;
}

function money(amountCents, currency) {
  return `${(Number(amountCents || 0) / 100).toFixed(2)} ${currency || 'KES'}`;
}

/**
 * Create an order, verify the pool has room, and start payment.
 * Returns { provider, checkout_url, order, payment_instructions }.
 */
async function startUpgrade(req, adminId, tierId) {
  const order = await quota.createUpgradeOrder(adminId, tierId);

  if (order.amount_cents === 0) {
    const result = await quota.applyOrderPaid(order.id, 'free', 'free');
    if (!result.applied) {
      throw new StorageQuotaError('STORAGE_UPGRADES_UNAVAILABLE', 'The upgrade could not be applied right now. Please contact the administrator.', 409);
    }
    return { provider: 'free', checkout_url: null, order: result.order, payment_instructions: null };
  }

  const stripe = await stripeReady();
  if (stripe.ready) {
    try {
      const client = await stripeClient(stripe.value);
      const base = (await getFrontendBaseUrl(req)).replace(/\/+$/, '');
      const session = await client.checkout.sessions.create({
        mode: 'payment',
        client_reference_id: order.id,
        metadata: { picpeak_storage_order_id: order.id, picpeak_origin: base },
        payment_intent_data: { metadata: { picpeak_storage_order_id: order.id } },
        line_items: [{
          quantity: 1,
          price_data: {
            currency: String(order.currency || 'KES').toLowerCase(),
            unit_amount: Number(order.amount_cents),
            product_data: {
              name: `Storage upgrade: ${order.tier?.name || 'Storage plan'}`,
              description: `${formatBytes(order.tier?.quota_bytes || 0)} storage quota`,
            },
          },
        }],
        expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
        success_url: `${base}/admin/storage?upgrade=success&order=${order.id}`,
        cancel_url: `${base}/admin/storage?upgrade=cancelled&order=${order.id}`,
      }, { idempotencyKey: `picpeak-storage-${order.id}` });

      const now = new Date().toISOString();
      await db('storage_upgrade_orders').where({ id: order.id }).where({ status: 'pending' }).update({
        provider: 'stripe',
        checkout_session_id: session.id,
        expires_at: new Date(Number(session.expires_at) * 1000).toISOString(),
        updated_at: now,
      });
      const fresh = await db('storage_upgrade_orders').where({ id: order.id }).first();
      return {
        provider: 'stripe',
        checkout_url: session.url,
        order: quota.formatOrder(fresh, { tier: order.tier }),
        payment_instructions: null,
      };
    } catch (err) {
      await db('storage_upgrade_orders').where({ id: order.id }).where({ status: 'pending' }).update({
        status: 'cancelled',
        last_error: `payment_start_failed: ${String(err.message || '').slice(0, 200)}`,
        updated_at: new Date().toISOString(),
      });
      logger.error('Storage upgrade: payment session could not be created', { orderId: order.id, error: err.message });
      throw new StorageQuotaError('STORAGE_PAYMENT_START_FAILED', 'Could not start the payment. Please try again.', 502);
    }
  }

  // Manual payment (e.g. mobile money/bank transfer) verified by a superadmin.
  const now = new Date().toISOString();
  await db('storage_upgrade_orders').where({ id: order.id }).where({ status: 'pending' }).update({ provider: 'manual', updated_at: now });
  const fresh = await db('storage_upgrade_orders').where({ id: order.id }).first();
  const reference = `STORAGE-${String(order.id).slice(0, 8).toUpperCase()}`;
  return {
    provider: 'manual',
    checkout_url: null,
    order: quota.formatOrder(fresh, { tier: order.tier }),
    payment_instructions: {
      reference,
      amount_cents: order.amount_cents,
      currency: order.currency,
      text: `Pay ${money(order.amount_cents, order.currency)} and quote reference ${reference}. Your plan is applied once the payment is verified.`,
    },
  };
}

/**
 * Stripe webhook reconciliation. Returns true when the event belongs to a
 * storage order (so the photo-sales handlers are skipped).
 */
async function reconcileWebhook(event, client) {
  const session = event?.data?.object;
  const orderId = session?.metadata?.picpeak_storage_order_id;
  if (!orderId) return false;

  const type = event.type;
  if (type === 'checkout.session.completed' || type === 'checkout.session.async_payment_succeeded') {
    // Never trust the event copy alone: re-fetch the authoritative session.
    const full = await client.checkout.sessions.retrieve(session.id);
    if (full?.metadata?.picpeak_storage_order_id !== orderId) return true;
    if (full.payment_status !== 'paid') return true; // async payment still settling

    const order = await db('storage_upgrade_orders').where({ id: orderId }).first();
    if (!order) {
      logger.warn('Storage upgrade: paid session has no matching order', { orderId });
      return true;
    }
    const amountOk = Number(full.amount_total) === Number(order.amount_cents);
    const currencyOk = String(full.currency || '').toUpperCase() === String(order.currency || '').toUpperCase();
    if (!amountOk || !currencyOk) {
      await quota.raiseAlert(db, {
        kind: 'payment_amount_mismatch',
        message: `Stripe payment ${full.id} (${full.amount_total} ${full.currency}) does not match storage order ${order.id} (${order.amount_cents} ${order.currency}). Not applied.`,
        photographerId: order.photographer_id,
        orderId: order.id,
      });
      return true;
    }
    await quota.applyOrderPaid(order.id, 'stripe', String(full.payment_intent || full.id));
    return true;
  }

  if (type === 'checkout.session.expired' || type === 'checkout.session.async_payment_failed') {
    const now = new Date().toISOString();
    await db('storage_upgrade_orders')
      .where({ id: orderId, status: 'pending' })
      .where((q) => q.where('checkout_session_id', session.id).orWhereNull('checkout_session_id'))
      .update({ status: type === 'checkout.session.expired' ? 'cancelled' : 'failed', last_error: type === 'checkout.session.expired' ? 'checkout_expired' : 'payment_failed', updated_at: now });
    return true;
  }
  return true;
}

module.exports = { startUpgrade, reconcileWebhook, isStripeReady, stripeReady };

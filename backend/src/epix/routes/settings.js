/**
 * Epix Settings routes.
 * Covers: branding, watermark, receipt, payment gateway, USSD, delivery, security.
 * Tables: admin_settings, brand_settings, receipt_settings, payment_gateways,
 *         platform_settings, sms_credit_packages, storage_tiers
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// ── Branding ──────────────────────────────────────────────────────
// GET /api/epix/settings/branding
router.get('/branding', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'brand_settings',
      `select=*&admin_id=eq.${req.epixAdminId}&limit=1`
    );
    if (error) return res.status(502).json({ error });
    res.json({ branding: data?.[0] || null });
  } catch (err) {
    logger.error('[epix] branding get error:', err);
    res.status(500).json({ error: 'Failed to load branding' });
  }
});

// PUT /api/epix/settings/branding
router.put('/branding', async (req, res) => {
  try {
    const { data, error } = await supabase.restFetch(
      supabase.restUrl('brand_settings', `admin_id=eq.${req.epixAdminId}`),
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(req.body),
      }
    );
    if (error) return res.status(502).json({ error });
    res.json({ branding: data?.[0] });
  } catch (err) {
    logger.error('[epix] branding update error:', err);
    res.status(500).json({ error: 'Failed to update branding' });
  }
});

// ── Watermark ─────────────────────────────────────────────────────
// GET /api/epix/settings/watermark
router.get('/watermark', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'admin_settings',
      `select=watermark_text,watermark_opacity,watermark_rotation,watermark_position&admin_id=eq.${req.epixAdminId}&limit=1`
    );
    if (error) return res.status(502).json({ error });
    res.json({ watermark: data?.[0] || null });
  } catch (err) {
    logger.error('[epix] watermark get error:', err);
    res.status(500).json({ error: 'Failed to load watermark settings' });
  }
});

// PUT /api/epix/settings/watermark
router.put('/watermark', async (req, res) => {
  try {
    const { data, error } = await supabase.restFetch(
      supabase.restUrl('admin_settings', `admin_id=eq.${req.epixAdminId}`),
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(req.body),
      }
    );
    if (error) return res.status(502).json({ error });
    res.json({ watermark: data?.[0] });
  } catch (err) {
    logger.error('[epix] watermark update error:', err);
    res.status(500).json({ error: 'Failed to update watermark' });
  }
});

// ── Receipt ───────────────────────────────────────────────────────
// GET /api/epix/settings/receipt
router.get('/receipt', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'receipt_settings',
      `select=*&photographer_id=eq.${req.epixAdminId}&limit=1`
    );
    if (error) return res.status(502).json({ error });
    res.json({ receipt: data?.[0] || null });
  } catch (err) {
    logger.error('[epix] receipt get error:', err);
    res.status(500).json({ error: 'Failed to load receipt settings' });
  }
});

// PUT /api/epix/settings/receipt
router.put('/receipt', async (req, res) => {
  try {
    const { data, error } = await supabase.restFetch(
      supabase.restUrl('receipt_settings', `photographer_id=eq.${req.epixAdminId}`),
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(req.body),
      }
    );
    if (error) return res.status(502).json({ error });
    res.json({ receipt: data?.[0] });
  } catch (err) {
    logger.error('[epix] receipt update error:', err);
    res.status(500).json({ error: 'Failed to update receipt settings' });
  }
});

// ── Payment Gateway ───────────────────────────────────────────────
// GET /api/epix/settings/payment
router.get('/payment', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'payment_gateways',
      `select=id,shortcode,till_number,business_name,is_active&admin_id=eq.${req.epixAdminId}&limit=1`
    );
    if (error) return res.status(502).json({ error });
    res.json({ payment: data?.[0] || null });
  } catch (err) {
    logger.error('[epix] payment get error:', err);
    res.status(500).json({ error: 'Failed to load payment settings' });
  }
});

// PUT /api/epix/settings/payment
router.put('/payment', async (req, res) => {
  try {
    const { data, error } = await supabase.restFetch(
      supabase.restUrl('payment_gateways', `admin_id=eq.${req.epixAdminId}`),
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(req.body),
      }
    );
    if (error) return res.status(502).json({ error });
    res.json({ payment: data?.[0] });
  } catch (err) {
    logger.error('[epix] payment update error:', err);
    res.status(500).json({ error: 'Failed to update payment settings' });
  }
});

// ── USSD ──────────────────────────────────────────────────────────
// GET /api/epix/settings/ussd
router.get('/ussd', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'platform_settings',
      "select=key,value&key=in.(ussd_prefix,ussd_api_key,ussd_username,ussd_enabled)"
    );
    if (error) return res.status(502).json({ error });
    const ussd = {};
    (data || []).forEach((r) => { ussd[r.key] = r.value; });
    res.json({ ussd });
  } catch (err) {
    logger.error('[epix] ussd get error:', err);
    res.status(500).json({ error: 'Failed to load USSD settings' });
  }
});

// PUT /api/epix/settings/ussd
router.put('/ussd', async (req, res) => {
  try {
    const entries = Object.entries(req.body).map(([key, value]) => ({ key, value }));
    const { error } = await supabase.insertMany('platform_settings', entries);
    if (error) return res.status(502).json({ error });
    res.json({ success: true });
  } catch (err) {
    logger.error('[epix] ussd update error:', err);
    res.status(500).json({ error: 'Failed to update USSD settings' });
  }
});

// ── Delivery (SMS credits + storage purchase) ─────────────────────
// GET /api/epix/settings/delivery
router.get('/delivery', async (req, res) => {
  try {
    const [smsPkgRes, storageRes] = await Promise.all([
      supabase.select('sms_credit_packages', 'select=*&order=price.asc'),
      supabase.select('storage_tiers', 'select=*&order=display_order.asc'),
    ]);
    res.json({
      smsPackages: smsPkgRes.data || [],
      storageTiers: storageRes.data || [],
      error: smsPkgRes.error || storageRes.error || null,
    });
  } catch (err) {
    logger.error('[epix] delivery get error:', err);
    res.status(500).json({ error: 'Failed to load delivery settings' });
  }
});

module.exports = router;

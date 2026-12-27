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
const { pickFields } = require('../utils/request');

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
    const updates = pickFields(req.body, [
      'brand_name', 'tagline', 'logo_url', 'app_display_name', 'watermark_text',
      'watermark_logo_url', 'watermark_opacity', 'watermark_rotation',
      'watermark_size', 'watermark_position', 'embed_client_name',
      'embed_gallery_code', 'block_screenshots', 'custom_app_icon_url',
      'custom_package_name',
    ]);
    const { data, error } = await supabase.restFetch(
      supabase.restUrl('brand_settings', `admin_id=eq.${req.epixAdminId}`),
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(updates),
      }
    );
    if (error) return res.status(502).json({ error });
    let row = data?.[0];
    if (!row) {
      const ins = await supabase.insert('brand_settings', {
        admin_id: req.epixAdminId,
        ...updates,
      });
      if (ins.error) return res.status(502).json({ error: ins.error });
      row = ins.data?.[0] || null;
    }
    res.json({ branding: row });
  } catch (err) {
    logger.error('[epix] branding update error:', err);
    res.status(500).json({ error: 'Failed to update branding' });
  }
});

// ── Watermark ─────────────────────────────────────────────────────
// GET /api/epix/settings/watermark
// Watermark fields live on brand_settings (source: BrandingContext.update),
// not admin_settings — admin_settings only carries watermark_text.
router.get('/watermark', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'brand_settings',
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
    const updates = pickFields(req.body, [
      'watermark_text', 'watermark_opacity', 'watermark_rotation', 'watermark_position',
    ]);
    const { data, error } = await supabase.restFetch(
      supabase.restUrl('brand_settings', `admin_id=eq.${req.epixAdminId}`),
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(updates),
      }
    );
    if (error) return res.status(502).json({ error });
    let row = data?.[0];
    if (!row) {
      // No brand_settings row yet — create one carrying just this watermark.
      const insertRes = await supabase.insert('brand_settings', {
        admin_id: req.epixAdminId,
        ...updates,
      });
      if (insertRes.error) return res.status(502).json({ error: insertRes.error });
      row = insertRes.data?.[0] || null;
    }
    res.json({ watermark: row });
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
    const updates = { ...req.body };
    const safeUpdates = pickFields(updates, [
      'business_name', 'business_tagline', 'logo_url', 'phone', 'email',
      'address', 'website', 'till_number', 'paybill_number', 'business_short_code',
      'primary_color', 'secondary_color', 'footer_text', 'terms_and_conditions',
      'show_qr_code', 'show_logo', 'show_tax', 'tax_percent', 'template',
    ]);
    const { data, error } = await supabase.restFetch(
      supabase.restUrl('receipt_settings', `photographer_id=eq.${req.epixAdminId}`),
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(safeUpdates),
      }
    );
    if (error) return res.status(502).json({ error });
    let row = data?.[0];
    if (!row && Object.keys(safeUpdates).length) {
      // No receipt row yet — create it (mirrors update_receipt_settings()).
      const insertRes = await supabase.insert('receipt_settings', {
        photographer_id: req.epixAdminId,
        ...safeUpdates,
      });
      if (insertRes.error) return res.status(502).json({ error: insertRes.error });
      row = insertRes.data?.[0] || null;
    }
    res.json({ receipt: row });
  } catch (err) {
    logger.error('[epix] receipt update error:', err);
    res.status(500).json({ error: 'Failed to update receipt settings' });
  }
});

// ── Payment Gateway ───────────────────────────────────────────────
// Fields are split across three live tables:
//   payment_gateways  → shortcode, till_number, business_name, is_active
//   payment_settings  → mpesa_consumer_key / mpesa_consumer_secret / mpesa_passkey
//   admin_settings    → mpesa_paybill, mpesa_account_reference
// GET /api/epix/settings/payment
router.get('/payment', async (req, res) => {
  try {
    const [gwRes, credRes, adminRes] = await Promise.all([
      supabase.select(
        'payment_gateways',
        `select=id,shortcode,till_number,business_name,is_active&admin_id=eq.${req.epixAdminId}&limit=1`
      ),
      supabase.select(
        'payment_settings',
        `select=mpesa_shortcode,is_active&admin_id=eq.${req.epixAdminId}&limit=1`
      ),
      supabase.select(
        'admin_settings',
        `select=mpesa_paybill,mpesa_account_reference&admin_id=eq.${req.epixAdminId}&limit=1`
      ),
    ]);
    if (gwRes.error) return res.status(502).json({ error: gwRes.error });
    const gw = gwRes.data?.[0] || null;
    const adminRow = adminRes.data?.[0] || null;
    res.json({
      payment: gw
        ? {
            ...gw,
            paybill_number: adminRow?.mpesa_paybill || null,
            account_number: adminRow?.mpesa_account_reference || null,
            has_credentials: !!credRes.data?.[0]?.mpesa_shortcode,
          }
        : null,
    });
  } catch (err) {
    logger.error('[epix] payment get error:', err);
    res.status(500).json({ error: 'Failed to load payment settings' });
  }
});

// PUT /api/epix/settings/payment
router.put('/payment', async (req, res) => {
  try {
    const body = req.body || {};

    // 1. Gateway business fields → payment_gateways
    const gwUpdates = pickFields(body, [
      'shortcode', 'till_number', 'business_name', 'is_active',
    ]);
    // paybill/account live on admin_settings under different names.
    const adminUpdates = {};
    if (body.paybill_number !== undefined) adminUpdates.mpesa_paybill = body.paybill_number;
    if (body.account_number !== undefined) adminUpdates.mpesa_account_reference = body.account_number;
    // Daraja credentials → payment_settings (write-only, mapped names).
    const credUpdates = {};
    if (body.consumer_key) credUpdates.mpesa_consumer_key = body.consumer_key;
    if (body.consumer_secret) credUpdates.mpesa_consumer_secret = body.consumer_secret;
    if (body.passkey) credUpdates.mpesa_passkey = body.passkey;
    if (body.shortcode) credUpdates.mpesa_shortcode = body.shortcode;

    const errors = [];

    if (Object.keys(gwUpdates).length) {
      const { data, error } = await supabase.restFetch(
        supabase.restUrl('payment_gateways', `admin_id=eq.${req.epixAdminId}`),
        { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(gwUpdates) }
      );
      if (error) errors.push(error);
      else if (!data?.[0]) {
        const ins = await supabase.insert('payment_gateways', {
          admin_id: req.epixAdminId,
          ...gwUpdates,
        });
        if (ins.error) errors.push(ins.error);
      }
    }

    if (Object.keys(adminUpdates).length) {
      const { data, error } = await supabase.restFetch(
        supabase.restUrl('admin_settings', `admin_id=eq.${req.epixAdminId}`),
        { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(adminUpdates) }
      );
      if (error) {
        errors.push(error);
      } else if (!data?.length) {
        // PATCH on a missing row returns [] — create it.
        const ins = await supabase.insert('admin_settings', {
          admin_id: req.epixAdminId,
          ...adminUpdates,
        });
        if (ins.error) errors.push(ins.error);
      }
    }

    if (Object.keys(credUpdates).length) {
      const { data, error } = await supabase.restFetch(
        supabase.restUrl('payment_settings', `admin_id=eq.${req.epixAdminId}`),
        { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(credUpdates) }
      );
      if (error) {
        errors.push(error);
      } else if (!data?.length) {
        // These four credential columns are NOT NULL without defaults.
        const ins = await supabase.insert('payment_settings', {
          mpesa_shortcode: '',
          mpesa_consumer_key: '',
          mpesa_consumer_secret: '',
          mpesa_passkey: '',
          ...credUpdates,
          admin_id: req.epixAdminId,
        });
        if (ins.error) errors.push(ins.error);
      }
    }

    if (errors.length) return res.status(502).json({ error: errors[0] });

    const { data: after } = await supabase.select(
      'payment_gateways',
      `select=id,shortcode,till_number,business_name,is_active&admin_id=eq.${req.epixAdminId}&limit=1`
    );
    res.json({ payment: after?.[0] || null });
  } catch (err) {
    logger.error('[epix] payment update error:', err);
    res.status(500).json({ error: 'Failed to update payment settings' });
  }
});

// ── USSD ──────────────────────────────────────────────────────────
// GET /api/epix/settings/ussd
router.get('/ussd', async (req, res) => {
  res.status(403).json({ error: 'USSD credentials are platform-managed and cannot be read by photographer accounts.' });
});

// PUT /api/epix/settings/ussd
router.put('/ussd', async (req, res) => {
  res.status(403).json({ error: 'USSD credentials are platform-managed and cannot be changed by photographer accounts.' });
});

// ── Delivery (SMS credits + storage purchase) ─────────────────────
// GET /api/epix/settings/delivery
router.get('/delivery', async (req, res) => {
  try {
    const [smsPkgRes, storageRes] = await Promise.all([
      supabase.select('sms_credit_packages', 'select=*&order=price.asc'),
      supabase.select('storage_tiers', 'select=*&order=display_order.asc'),
    ]);
    // storage_tiers is optional schema — a missing relation degrades to an
    // empty list instead of failing the whole page.
    if (storageRes.error) {
      logger.warn('[epix] delivery: storage_tiers unavailable', storageRes.error);
    }
    res.json({
      smsPackages: smsPkgRes.data || [],
      storageTiers: storageRes.error ? [] : (storageRes.data || []),
      error: smsPkgRes.error || null,
    });
  } catch (err) {
    logger.error('[epix] delivery get error:', err);
    res.status(500).json({ error: 'Failed to load delivery settings' });
  }
});

// ── Security (contact info) ───────────────────────────────────────
// Password changes go through Supabase Auth client-side; this endpoint
// only updates the profile contact fields that live behind RLS.
// PUT /api/epix/settings/security
router.put('/security', async (req, res) => {
  try {
    const updates = pickFields(req.body, ['name', 'phone']);
    if (!Object.keys(updates).length) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }
    const { data, error } = await supabase.restFetch(
      supabase.restUrl('user_profiles', `id=eq.${req.epixAdminId}`),
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(updates),
      }
    );
    if (error) return res.status(502).json({ error });
    const profile = data?.[0] || null;
    res.json({
      profile: profile
        ? { id: profile.id, name: profile.name, phone: profile.phone }
        : null,
    });
  } catch (err) {
    logger.error('[epix] security update error:', err);
    res.status(500).json({ error: 'Failed to update contact info' });
  }
});

module.exports = router;

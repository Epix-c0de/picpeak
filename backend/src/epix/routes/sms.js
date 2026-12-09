/**
 * Epix SMS routes.
 * Source: photographer-dashboard settings + admin-app settings/messaging.tsx
 * Tables: sms_logs, sms_credits, sms_credit_packages, sms_purchase_transactions
 * Edge Functions: send_sms, buy_sms, mpesa-stk-push
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// GET /api/epix/sms/credits — credit balance + packages
router.get('/credits', async (req, res) => {
  try {
    const [balanceRes, packagesRes] = await Promise.all([
      supabase.select('user_profiles', `select=sms_credits&id=eq.${req.epixAdminId}`),
      supabase.select('sms_credit_packages', 'select=*&order=price.asc'),
    ]);
    res.json({
      balance: balanceRes.data?.[0]?.sms_credits ?? 0,
      packages: packagesRes.data || [],
      error: balanceRes.error || packagesRes.error || null,
    });
  } catch (err) {
    logger.error('[epix] sms credits error:', err);
    res.status(500).json({ error: 'Failed to load SMS credits' });
  }
});

// GET /api/epix/sms/logs — SMS history
router.get('/logs', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'sms_logs',
      'select=*,clients(name)&order=created_at.desc&limit=100'
    );
    if (error) return res.status(502).json({ error });
    res.json({ logs: data || [] });
  } catch (err) {
    logger.error('[epix] sms logs error:', err);
    res.status(500).json({ error: 'Failed to load SMS logs' });
  }
});

// POST /api/epix/sms/send — send SMS to a client
router.post('/send', async (req, res) => {
  try {
    const { to, message } = req.body;
    if (!to || !message) return res.status(400).json({ error: 'to and message are required' });

    const resp = await fetch(`${supabase.SUPABASE_URL}/functions/v1/send_sms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY,
      },
      body: JSON.stringify({ to, message }),
    });
    const body = await resp.json().catch(() => ({}));
    res.status(resp.ok ? 200 : 502).json(body);
  } catch (err) {
    logger.error('[epix] sms send error:', err);
    res.status(500).json({ error: 'Failed to send SMS' });
  }
});

// POST /api/epix/sms/buy — purchase SMS credits via M-Pesa STK push
router.post('/buy', async (req, res) => {
  try {
    const { package_id, phone } = req.body;
    if (!package_id || !phone) {
      return res.status(400).json({ error: 'package_id and phone are required' });
    }
    const resp = await fetch(`${supabase.SUPABASE_URL}/functions/v1/buy_sms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY,
      },
      body: JSON.stringify({ package_id, phone, admin_id: req.epixAdminId }),
    });
    const body = await resp.json().catch(() => ({}));
    res.status(resp.ok ? 200 : 502).json(body);
  } catch (err) {
    logger.error('[epix] sms buy error:', err);
    res.status(500).json({ error: 'Failed to initiate SMS purchase' });
  }
});

module.exports = router;

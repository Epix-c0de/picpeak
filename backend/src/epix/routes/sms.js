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
    if (balanceRes.error || packagesRes.error) {
      return res.status(502).json({ error: balanceRes.error || packagesRes.error });
    }
    res.json({
      balance: balanceRes.data?.[0]?.sms_credits ?? 0,
      packages: packagesRes.data || [],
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
      `select=*,clients(name)&owner_admin_id=eq.${req.epixAdminId}&order=created_at.desc&limit=100`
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
  res.status(503).json({
    error: 'SMS sending is disabled until the Supabase function enforces photographer ownership.',
    code: 'FEATURE_REQUIRES_AUTHORIZATION_HARDENING',
  });
});

// POST /api/epix/sms/buy — purchase SMS credits via M-Pesa STK push
router.post('/buy', async (req, res) => {
  res.status(503).json({
    error: 'SMS purchases are disabled until the Supabase function enforces photographer ownership.',
    code: 'FEATURE_REQUIRES_AUTHORIZATION_HARDENING',
  });
});

module.exports = router;

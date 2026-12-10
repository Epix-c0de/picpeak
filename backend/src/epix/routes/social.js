/**
 * Epix Social routes.
 * Source: photographer-dashboard/src/app/dashboard/social/page.tsx
 * Tables: social_connections, social_shares
 * Edge Functions: social-connect, share-instagram, share-facebook, share-tiktok
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// GET /api/epix/social/connections — list social connections
router.get('/connections', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'social_connections',
      `select=id,photographer_id,platform,profile_id,profile_name,profile_url,is_active,created_at,updated_at&photographer_id=eq.${req.epixAdminId}&order=created_at.desc`
    );
    if (error) return res.status(502).json({ error });
    res.json({ connections: data || [] });
  } catch (err) {
    logger.error('[epix] social connections error:', err);
    res.status(500).json({ error: 'Failed to load social connections' });
  }
});

// POST /api/epix/social/connect — connect a platform
router.post('/connect', async (req, res) => {
  res.status(503).json({
    error: 'Social account connections are disabled until the Supabase function enforces account ownership.',
    code: 'FEATURE_REQUIRES_AUTHORIZATION_HARDENING',
  });
});

// GET /api/epix/social/shares — share history
router.get('/shares', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'social_shares',
      `select=*&photographer_id=eq.${req.epixAdminId}&order=created_at.desc&limit=100`
    );
    if (error) return res.status(502).json({ error });
    res.json({ shares: data || [] });
  } catch (err) {
    logger.error('[epix] social shares error:', err);
    res.status(500).json({ error: 'Failed to load share history' });
  }
});

module.exports = router;

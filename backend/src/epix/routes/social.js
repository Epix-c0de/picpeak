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
      'select=*&order=created_at.desc'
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
  try {
    const { platform } = req.body;
    const resp = await fetch(
      `${supabase.SUPABASE_URL}/functions/v1/social-connect`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY}`,
          apikey: process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY,
        },
        body: JSON.stringify({ platform, admin_id: req.epixAdminId }),
      }
    );
    const body = await resp.json().catch(() => ({}));
    res.status(resp.ok ? 200 : 502).json(body);
  } catch (err) {
    logger.error('[epix] social connect error:', err);
    res.status(500).json({ error: 'Failed to connect platform' });
  }
});

// GET /api/epix/social/shares — share history
router.get('/shares', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'social_shares',
      'select=*&order=created_at.desc&limit=100'
    );
    if (error) return res.status(502).json({ error });
    res.json({ shares: data || [] });
  } catch (err) {
    logger.error('[epix] social shares error:', err);
    res.status(500).json({ error: 'Failed to load share history' });
  }
});

module.exports = router;

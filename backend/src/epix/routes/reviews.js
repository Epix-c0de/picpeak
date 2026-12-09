/**
 * Epix Reviews routes.
 * Source: photographer-dashboard/src/app/dashboard/reviews/page.tsx
 * Tables: reviews, clients, galleries; RPC: get_review_stats
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// GET /api/epix/reviews — list reviews + stats
router.get('/', async (req, res) => {
  try {
    const [reviewsRes, statsRes] = await Promise.all([
      supabase.select('reviews', 'select=*,clients(name),galleries(name)&order=created_at.desc'),
      supabase.rpc('get_review_stats', { p_photographer_id: req.epixAdminId }),
    ]);

    res.json({
      reviews: reviewsRes.data || [],
      stats: statsRes.data || null,
      error: reviewsRes.error || statsRes.error || null,
    });
  } catch (err) {
    logger.error('[epix] reviews list error:', err);
    res.status(500).json({ error: 'Failed to load reviews' });
  }
});

// POST /api/epix/reviews/request — send a review request via SMS/WhatsApp
router.post('/request', async (req, res) => {
  try {
    const { gallery_id, client_id, method } = req.body;
    // Invoke the existing edge function
    const resp = await fetch(
      `${supabase.SUPABASE_URL}/functions/v1/send-review-request`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY}`,
          apikey: process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY,
        },
        body: JSON.stringify({ gallery_id, client_id, method }),
      }
    );
    const body = await resp.json().catch(() => ({}));
    res.status(resp.ok ? 200 : 502).json(body);
  } catch (err) {
    logger.error('[epix] review request error:', err);
    res.status(500).json({ error: 'Failed to send review request' });
  }
});

module.exports = router;

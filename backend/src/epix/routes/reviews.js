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
      supabase.select(
        'reviews',
        `select=*,clients(name),galleries(name)&photographer_id=eq.${req.epixAdminId}&order=created_at.desc`
      ),
      supabase.rpc('get_review_stats', { p_photographer_id: req.epixAdminId }),
    ]);

    if (reviewsRes.error || statsRes.error) {
      return res.status(502).json({ error: reviewsRes.error || statsRes.error });
    }
    res.json({
      reviews: reviewsRes.data || [],
      stats: statsRes.data || null,
    });
  } catch (err) {
    logger.error('[epix] reviews list error:', err);
    res.status(500).json({ error: 'Failed to load reviews' });
  }
});

// POST /api/epix/reviews/request — send a review request via SMS/WhatsApp
router.post('/request', async (req, res) => {
  res.status(503).json({
    error: 'Review requests are disabled until the Supabase function enforces photographer ownership.',
    code: 'FEATURE_REQUIRES_AUTHORIZATION_HARDENING',
  });
});

module.exports = router;

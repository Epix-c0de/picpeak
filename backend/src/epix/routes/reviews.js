/**
 * Epix Reviews routes.
 * Source: photographer-dashboard/src/app/dashboard/reviews/page.tsx
 * Tables: reviews, clients, galleries, user_profiles
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// GET /api/epix/reviews — list reviews + stats
router.get('/', async (req, res) => {
  try {
    const adminId = req.epixAdminId;
    const { data, error } = await supabase.select(
      'reviews',
      `select=*&photographer_id=eq.${adminId}&order=created_at.desc`
    );
    if (error) return res.status(502).json({ error });

    const rows = data || [];
    const clientIds = [...new Set(rows.map((r) => r.client_id).filter(Boolean))];
    const galleryIds = [...new Set(rows.map((r) => r.gallery_id).filter(Boolean))];

    // reviews has no FK to clients/galleries, so resolve names separately.
    const [clientsRes, profilesRes, galleriesRes] = await Promise.all([
      clientIds.length
        ? supabase.select('clients', `select=id,name&id=in.(${clientIds.join(',')})`)
        : Promise.resolve({ data: [], error: null }),
      clientIds.length
        ? supabase.select('user_profiles', `select=id,name&id=in.(${clientIds.join(',')})`)
        : Promise.resolve({ data: [], error: null }),
      galleryIds.length
        ? supabase.select('galleries', `select=id,name&id=in.(${galleryIds.join(',')})`)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (clientsRes.error || galleriesRes.error) {
      return res.status(502).json({ error: clientsRes.error || galleriesRes.error });
    }

    const nameMap = new Map();
    (profilesRes.data || []).forEach((p) => nameMap.set(p.id, p.name));
    (clientsRes.data || []).forEach((c) => {
      if (c.name) nameMap.set(c.id, c.name);
    });
    const galleryMap = new Map((galleriesRes.data || []).map((g) => [g.id, g.name]));

    const reviews = rows.map((r) => ({
      ...r,
      clients: r.client_id && nameMap.has(r.client_id) ? { name: nameMap.get(r.client_id) } : null,
      galleries: r.gallery_id && galleryMap.has(r.gallery_id)
        ? { name: galleryMap.get(r.gallery_id) }
        : null,
    }));

    const dist = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let sum = 0;
    rows.forEach((r) => {
      const rating = Number(r.rating) || 0;
      sum += rating;
      if (dist[rating] !== undefined) dist[rating] += 1;
    });

    const stats = {
      total_reviews: rows.length,
      average_rating: rows.length ? sum / rows.length : 0,
      five_star_count: dist[5],
      four_star_count: dist[4],
      three_star_count: dist[3],
      two_star_count: dist[2],
      one_star_count: dist[1],
    };

    res.json({ reviews, stats });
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

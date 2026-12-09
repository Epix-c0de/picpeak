/**
 * Epix Packages routes.
 * Source: photographer-dashboard/src/app/dashboard/packages/page.tsx
 * Tables: packages, notifications, user_profiles
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// GET /api/epix/packages — list packages for the authenticated admin
router.get('/', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'packages',
      'select=*&order=created_at.desc'
    );
    if (error) return res.status(502).json({ error });
    res.json({ packages: data || [] });
  } catch (err) {
    logger.error('[epix] packages list error:', err);
    res.status(500).json({ error: 'Failed to load packages' });
  }
});

// POST /api/epix/packages — create a package + notify all clients
router.post('/', async (req, res) => {
  try {
    const { data, error } = await supabase.insert('packages', req.body);
    if (error) return res.status(502).json({ error });

    // Notify all clients about the new package (fire-and-forget)
    const pkg = data?.[0];
    if (pkg) {
      supabase
        .select('user_profiles', "select=id&role=eq.client")
        .then(({ data: clients }) => {
          if (!clients?.length) return;
          const notifications = clients.map((c) => ({
            user_id: c.id,
            type: 'package',
            title: 'New Package Available!',
            body: `${pkg.name} - KES ${pkg.price}`,
          }));
          return supabase.insertMany('notifications', notifications);
        })
        .catch(() => {}); // non-critical
    }

    res.status(201).json({ package: pkg });
  } catch (err) {
    logger.error('[epix] packages create error:', err);
    res.status(500).json({ error: 'Failed to create package' });
  }
});

// PATCH /api/epix/packages/:id — update a package
router.patch('/:id', async (req, res) => {
  try {
    const { data, error } = await supabase.update(
      'packages',
      `id=eq.${req.params.id}`,
      req.body
    );
    if (error) return res.status(502).json({ error });
    res.json({ package: data?.[0] });
  } catch (err) {
    logger.error('[epix] packages update error:', err);
    res.status(500).json({ error: 'Failed to update package' });
  }
});

// DELETE /api/epix/packages/:id — delete a package
router.delete('/:id', async (req, res) => {
  try {
    const { error } = await supabase.remove('packages', `id=eq.${req.params.id}`);
    if (error) return res.status(502).json({ error });
    res.json({ success: true });
  } catch (err) {
    logger.error('[epix] packages delete error:', err);
    res.status(500).json({ error: 'Failed to delete package' });
  }
});

module.exports = router;

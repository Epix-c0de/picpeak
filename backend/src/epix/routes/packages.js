/**
 * Epix Packages routes.
 * Source: photographer-dashboard/src/app/dashboard/packages/page.tsx
 * Tables: packages, notifications, user_profiles
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');
const { isUuid, pickFields } = require('../utils/request');

// GET /api/epix/packages — list packages for the authenticated admin
router.get('/', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'packages',
      `select=*&owner_admin_id=eq.${req.epixAdminId}&order=created_at.desc`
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
    const packageData = pickFields(req.body, [
      'name', 'price', 'sms_included', 'storage_limit_gb', 'features',
      'is_active', 'description', 'detailed_description', 'is_popular',
    ]);
    if (typeof packageData.name !== 'string' || !packageData.name.trim()) {
      return res.status(400).json({ error: 'Package name is required' });
    }
    const { data, error } = await supabase.insert('packages', {
      ...packageData,
      name: packageData.name.trim(),
      owner_admin_id: req.epixAdminId,
    });
    if (error) return res.status(502).json({ error });

    const pkg = data?.[0];
    res.status(201).json({ package: pkg });
  } catch (err) {
    logger.error('[epix] packages create error:', err);
    res.status(500).json({ error: 'Failed to create package' });
  }
});

// PATCH /api/epix/packages/:id — update a package
router.patch('/:id', async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid package id' });
    const { data, error } = await supabase.update(
      'packages',
      `id=eq.${encodeURIComponent(req.params.id)}&owner_admin_id=eq.${req.epixAdminId}`,
      pickFields(req.body, [
        'name', 'price', 'sms_included', 'storage_limit_gb', 'features',
        'is_active', 'description', 'detailed_description', 'is_popular',
      ])
    );
    if (error) return res.status(502).json({ error });
    if (!data?.length) return res.status(404).json({ error: 'Package not found' });
    res.json({ package: data?.[0] });
  } catch (err) {
    logger.error('[epix] packages update error:', err);
    res.status(500).json({ error: 'Failed to update package' });
  }
});

// DELETE /api/epix/packages/:id — delete a package
router.delete('/:id', async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid package id' });
    const { data, error } = await supabase.remove(
      'packages',
      `id=eq.${encodeURIComponent(req.params.id)}&owner_admin_id=eq.${req.epixAdminId}`
    );
    if (error) return res.status(502).json({ error });
    if (!data?.length) return res.status(404).json({ error: 'Package not found' });
    res.json({ success: true });
  } catch (err) {
    logger.error('[epix] packages delete error:', err);
    res.status(500).json({ error: 'Failed to delete package' });
  }
});

module.exports = router;

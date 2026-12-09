/**
 * Epix Clients routes.
 * Source: photographer-dashboard/src/app/dashboard/clients/page.tsx
 * Tables: clients, galleries, gallery_photos, messages, user_profiles
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// GET /api/epix/clients — list clients for the authenticated admin
router.get('/', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'clients',
      `select=*&owner_admin_id=eq.${req.epixAdminId}&order=name.asc`
    );
    if (error) return res.status(502).json({ error });

    const clients = data || [];

    // Gallery counts per client
    const ids = clients.map((c) => c.id);
    let galleryCounts = new Map();
    if (ids.length > 0) {
      const { data: gals } = await supabase.select(
        'galleries',
        `select=client_id&client_id=in.(${ids.join(',')})`
      );
      (gals || []).forEach((g) => {
        galleryCounts.set(g.client_id, (galleryCounts.get(g.client_id) || 0) + 1);
      });
    }

    const enriched = clients.map((c) => ({
      ...c,
      gallery_count: galleryCounts.get(c.id) || 0,
    }));

    res.json({ clients: enriched });
  } catch (err) {
    logger.error('[epix] clients list error:', err);
    res.status(500).json({ error: 'Failed to load clients' });
  }
});

// POST /api/epix/clients — create a client
router.post('/', async (req, res) => {
  try {
    const { name, phone } = req.body;
    if (!phone) return res.status(400).json({ error: 'phone is required' });

    const normalizedPhone = phone.trim().replace(/[^\d+]/g, '');

    // Check for duplicate
    const { data: existing } = await supabase.select(
      'clients',
      `select=id&owner_admin_id=eq.${req.epixAdminId}&phone=eq.${encodeURIComponent(normalizedPhone)}`
    );
    if (existing?.length) {
      return res.status(409).json({ error: 'A client with this phone number already exists.' });
    }

    const { data, error } = await supabase.insert('clients', {
      owner_admin_id: req.epixAdminId,
      name: name?.trim() || normalizedPhone,
      phone: normalizedPhone,
      mobile_number: normalizedPhone,
      total_paid: 0,
    });
    if (error) return res.status(502).json({ error });
    res.status(201).json({ client: data?.[0] });
  } catch (err) {
    logger.error('[epix] clients create error:', err);
    res.status(500).json({ error: 'Failed to create client' });
  }
});

// DELETE /api/epix/clients/:id — delete client + cascade
router.delete('/:id', async (req, res) => {
  try {
    const clientId = req.params.id;

    // Cascade: gallery_photos → galleries → messages → client
    const { data: gals } = await supabase.select('galleries', `select=id&client_id=eq.${clientId}`);
    if (gals?.length) {
      const galIds = gals.map((g) => g.id);
      await supabase.remove('gallery_photos', `gallery_id=in.(${galIds.join(',')})`);
      await supabase.remove('galleries', `id=in.(${galIds.join(',')})`);
    }
    await supabase.remove('messages', `client_id=eq.${clientId}`);
    const { error } = await supabase.remove('clients', `id=eq.${clientId}`);
    if (error) return res.status(502).json({ error });
    res.json({ success: true });
  } catch (err) {
    logger.error('[epix] clients delete error:', err);
    res.status(500).json({ error: 'Failed to delete client' });
  }
});

// GET /api/epix/clients/:id/galleries — galleries for a client
router.get('/:id/galleries', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'galleries',
      `select=*&client_id=eq.${req.params.id}&order=created_at.desc`
    );
    if (error) return res.status(502).json({ error });
    res.json({ galleries: data || [] });
  } catch (err) {
    logger.error('[epix] client galleries error:', err);
    res.status(500).json({ error: 'Failed to load galleries' });
  }
});

module.exports = router;

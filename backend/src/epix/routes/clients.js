/**
 * Epix Clients routes.
 * Source: photographer-dashboard/src/app/dashboard/clients/page.tsx
 * Tables: clients, galleries, gallery_photos, messages, user_profiles
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');
const { isUuid } = require('../utils/request');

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
      const { data: gals, error: galleriesError } = await supabase.select(
        'galleries',
        `select=client_id&owner_admin_id=eq.${req.epixAdminId}&client_id=in.(${ids.join(',')})`
      );
      if (galleriesError) return res.status(502).json({ error: galleriesError });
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
    if (!isUuid(clientId)) return res.status(400).json({ error: 'Invalid client id' });

    const { data: ownedClients, error: clientError } = await supabase.select(
      'clients',
      `select=id,user_id&id=eq.${clientId}&owner_admin_id=eq.${req.epixAdminId}&limit=1`
    );
    if (clientError) return res.status(502).json({ error: clientError });
    if (!ownedClients?.length) return res.status(404).json({ error: 'Client not found' });

    // Cascade: gallery_photos → galleries → messages → client
    const { data: gals, error: galleriesError } = await supabase.select(
      'galleries',
      `select=id&client_id=eq.${clientId}&owner_admin_id=eq.${req.epixAdminId}`
    );
    if (galleriesError) return res.status(502).json({ error: galleriesError });
    if (gals?.length) {
      const galIds = gals.map((g) => g.id);
      const { error: photosError } = await supabase.remove(
        'gallery_photos',
        `gallery_id=in.(${galIds.join(',')})`
      );
      if (photosError) return res.status(502).json({ error: photosError });
      const { error: galleryDeleteError } = await supabase.remove(
        'galleries',
        `id=in.(${galIds.join(',')})&owner_admin_id=eq.${req.epixAdminId}`
      );
      if (galleryDeleteError) return res.status(502).json({ error: galleryDeleteError });
    }
    // messages.client_id references user_profiles.id, not clients.id.
    const messageClientId = ownedClients[0].user_id;
    if (messageClientId) {
      const { error: messagesError } = await supabase.remove(
        'messages',
        `client_id=eq.${messageClientId}&owner_admin_id=eq.${req.epixAdminId}`
      );
      if (messagesError) return res.status(502).json({ error: messagesError });
    }
    const { error } = await supabase.remove(
      'clients',
      `id=eq.${clientId}&owner_admin_id=eq.${req.epixAdminId}`
    );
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
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid client id' });
    const { data, error } = await supabase.select(
      'galleries',
      `select=*&client_id=eq.${req.params.id}&owner_admin_id=eq.${req.epixAdminId}&order=created_at.desc`
    );
    if (error) return res.status(502).json({ error });
    res.json({ galleries: data || [] });
  } catch (err) {
    logger.error('[epix] client galleries error:', err);
    res.status(500).json({ error: 'Failed to load galleries' });
  }
});

module.exports = router;

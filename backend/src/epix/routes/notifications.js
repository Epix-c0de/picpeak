/**
 * Epix Notifications routes.
 * Source: photographer-dashboard/src/app/dashboard/notifications/page.tsx
 * Tables: clients, notifications; Edge Function: send_sms
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');
const { isUuid } = require('../utils/request');

// GET /api/epix/notifications — recent notification history
router.get('/', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'notifications',
      `select=*&owner_admin_id=eq.${req.epixAdminId}&order=created_at.desc&limit=20`
    );
    if (error) return res.status(502).json({ error });
    res.json({ notifications: data || [] });
  } catch (err) {
    logger.error('[epix] notifications list error:', err);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

// POST /api/epix/notifications — broadcast to selected clients
// Body: { title, message, clientIds: string[], sendSms?: boolean }
router.post('/', async (req, res) => {
  try {
    const { title, message, clientIds = [], sendSms = false } = req.body;
    if (typeof title !== 'string' || !title.trim()
        || typeof message !== 'string' || !message.trim()
        || !Array.isArray(clientIds) || !clientIds.length) {
      return res.status(400).json({ error: 'title, message and clientIds are required' });
    }
    if (sendSms) {
      return res.status(503).json({
        error: 'SMS broadcasts are disabled until the Supabase SMS function enforces photographer ownership.',
        code: 'FEATURE_REQUIRES_AUTHORIZATION_HARDENING',
      });
    }
    if (clientIds.some((id) => !isUuid(id))) {
      return res.status(400).json({ error: 'clientIds must contain valid client IDs' });
    }

    const uniqueClientIds = [...new Set(clientIds)];
    const { data: clients, error: clientsError } = await supabase.select(
      'clients',
      `select=id,user_id&id=in.(${uniqueClientIds.join(',')})&owner_admin_id=eq.${req.epixAdminId}`
    );
    if (clientsError) return res.status(502).json({ error: clientsError });
    if ((clients || []).length !== uniqueClientIds.length || clients.some((client) => !client.user_id)) {
      return res.status(404).json({ error: 'One or more clients are not linked to this photographer' });
    }

    const rows = clients.map((client) => ({
      user_id: client.user_id,
      owner_admin_id: req.epixAdminId,
      title,
      message,
      type: 'admin_broadcast',
    }));
    const { error } = await supabase.insertMany('notifications', rows);
    if (error) return res.status(502).json({ error });

    res.status(201).json({ sent: rows.length, sms: false });
  } catch (err) {
    logger.error('[epix] notifications broadcast error:', err);
    res.status(500).json({ error: 'Failed to send notifications' });
  }
});

module.exports = router;

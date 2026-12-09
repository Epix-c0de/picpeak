/**
 * Epix Notifications routes.
 * Source: photographer-dashboard/src/app/dashboard/notifications/page.tsx
 * Tables: clients, notifications; Edge Function: send_sms
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// GET /api/epix/notifications — recent notification history
router.get('/', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'notifications',
      'select=*&order=created_at.desc&limit=20'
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
    if (!title || !message || !clientIds.length) {
      return res.status(400).json({ error: 'title, message and clientIds are required' });
    }

    // Insert in-app notifications
    const rows = clientIds.map((uid) => ({
      user_id: uid,
      type: 'admin_broadcast',
      title,
      body: message,
    }));
    const { error } = await supabase.insertMany('notifications', rows);
    if (error) return res.status(502).json({ error });

    // Optionally send SMS (fire-and-forget, 1 credit per client)
    if (sendSms) {
      clientIds.forEach((uid) => {
        fetch(`${supabase.SUPABASE_URL}/functions/v1/send_sms`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY}`,
            apikey: process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY,
          },
          body: JSON.stringify({ to: uid, message }),
        }).catch(() => {});
      });
    }

    res.status(201).json({ sent: clientIds.length, sms: sendSms });
  } catch (err) {
    logger.error('[epix] notifications broadcast error:', err);
    res.status(500).json({ error: 'Failed to send notifications' });
  }
});

module.exports = router;

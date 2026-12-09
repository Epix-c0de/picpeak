/**
 * Epix Support chat routes.
 * Source: photographer-dashboard/src/app/dashboard/support/page.tsx
 * Tables: support_messages, platform_settings
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// GET /api/epix/support/messages — load support conversation
router.get('/messages', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'support_messages',
      `select=*&photographer_id=eq.${req.epixAdminId}&order=created_at.asc`
    );
    if (error) return res.status(502).json({ error });
    res.json({ messages: data || [] });
  } catch (err) {
    logger.error('[epix] support messages error:', err);
    res.status(500).json({ error: 'Failed to load support messages' });
  }
});

// POST /api/epix/support/messages — send a support message
router.post('/messages', async (req, res) => {
  try {
    const { content } = req.body;
    if (!content) return res.status(400).json({ error: 'content is required' });

    const { data, error } = await supabase.insert('support_messages', {
      photographer_id: req.epixAdminId,
      content,
      sender_role: 'photographer',
      is_read: false,
    });
    if (error) return res.status(502).json({ error });
    res.status(201).json({ message: data?.[0] });
  } catch (err) {
    logger.error('[epix] support send error:', err);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

// PATCH /api/epix/support/messages/read — mark messages as read
router.patch('/messages/read', async (req, res) => {
  try {
    const { error } = await supabase.update(
      'support_messages',
      `photographer_id=eq.${req.epixAdminId}&sender_role=eq.super_admin&is_read=eq.false`,
      { is_read: true }
    );
    if (error) return res.status(502).json({ error });
    res.json({ success: true });
  } catch (err) {
    logger.error('[epix] support mark-read error:', err);
    res.status(500).json({ error: 'Failed to mark messages read' });
  }
});

// GET /api/epix/support/settings — platform settings (WhatsApp number, app links)
router.get('/settings', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'platform_settings',
      "select=key,value&key=in.(platform_whatsapp_number,platform_app_android_link,platform_app_ios_link)"
    );
    if (error) return res.status(502).json({ error });
    const settings = {};
    (data || []).forEach((r) => { settings[r.key] = r.value; });
    res.json({ settings });
  } catch (err) {
    logger.error('[epix] support settings error:', err);
    res.status(500).json({ error: 'Failed to load settings' });
  }
});

module.exports = router;

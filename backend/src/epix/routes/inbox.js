/**
 * Epix Inbox (client messenger) routes.
 * Source: photographer-dashboard/src/app/dashboard/inbox/page.tsx
 * Tables: clients, messages
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// GET /api/epix/inbox/conversations — list client conversations
router.get('/conversations', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'clients',
      'select=*&order=name.asc'
    );
    if (error) return res.status(502).json({ error });
    res.json({ conversations: data || [] });
  } catch (err) {
    logger.error('[epix] inbox conversations error:', err);
    res.status(500).json({ error: 'Failed to load conversations' });
  }
});

// GET /api/epix/inbox/messages/:clientId — load a conversation thread
router.get('/messages/:clientId', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'messages',
      `select=*&client_id=eq.${req.params.clientId}&order=created_at.asc`
    );
    if (error) return res.status(502).json({ error });
    res.json({ messages: data || [] });
  } catch (err) {
    logger.error('[epix] inbox thread error:', err);
    res.status(500).json({ error: 'Failed to load messages' });
  }
});

// POST /api/epix/inbox/messages — send a message to a client
router.post('/messages', async (req, res) => {
  try {
    const { client_id, content } = req.body;
    if (!client_id || !content) {
      return res.status(400).json({ error: 'client_id and content are required' });
    }
    const { data, error } = await supabase.insert('messages', {
      client_id,
      content,
      sender: 'admin',
      is_read: false,
    });
    if (error) return res.status(502).json({ error });
    res.status(201).json({ message: data?.[0] });
  } catch (err) {
    logger.error('[epix] inbox send error:', err);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

// PATCH /api/epix/inbox/messages/read/:clientId — mark thread as read
router.patch('/messages/read/:clientId', async (req, res) => {
  try {
    const { error } = await supabase.update(
      'messages',
      `client_id=eq.${req.params.clientId}&sender=eq.client&is_read=eq.false`,
      { is_read: true }
    );
    if (error) return res.status(502).json({ error });
    res.json({ success: true });
  } catch (err) {
    logger.error('[epix] inbox mark-read error:', err);
    res.status(500).json({ error: 'Failed to mark messages read' });
  }
});

module.exports = router;

/**
 * Epix Inbox (client messenger) routes.
 * Source: photographer-dashboard/src/app/dashboard/inbox/page.tsx
 * Tables: clients, messages
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');
const { isUuid } = require('../utils/request');

// GET /api/epix/inbox/conversations — list client conversations
router.get('/conversations', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'clients',
      `select=*&owner_admin_id=eq.${req.epixAdminId}&order=name.asc`
    );
    if (error) return res.status(502).json({ error });
    res.json({ conversations: data || [] });
  } catch (err) {
    logger.error('[epix] inbox conversations error:', err);
    res.status(500).json({ error: 'Failed to load conversations' });
  }
});

// Resolve a clients.id to the user_profiles.id stored in messages.client_id
async function resolveMessageClientId(clientId, adminId) {
  const { data, error } = await supabase.select(
    'clients',
    `select=id,user_id&id=eq.${clientId}&owner_admin_id=eq.${adminId}&limit=1`
  );
  if (error) return { error };
  if (!data?.length) return { notFound: true };
  return { messageClientId: data[0].user_id || null };
}

// GET /api/epix/inbox/messages/:clientId — load a conversation thread
router.get('/messages/:clientId', async (req, res) => {
  try {
    if (!isUuid(req.params.clientId)) return res.status(400).json({ error: 'Invalid client id' });
    const resolved = await resolveMessageClientId(req.params.clientId, req.epixAdminId);
    if (resolved.error) return res.status(502).json({ error: resolved.error });
    if (resolved.notFound) return res.status(404).json({ error: 'Client not found' });
    if (!resolved.messageClientId) return res.json({ messages: [] });

    const { data, error } = await supabase.select(
      'messages',
      `select=*&owner_admin_id=eq.${req.epixAdminId}&client_id=eq.${resolved.messageClientId}&order=created_at.asc`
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
    if (!isUuid(client_id)) return res.status(400).json({ error: 'Invalid client id' });
    const resolved = await resolveMessageClientId(client_id, req.epixAdminId);
    if (resolved.error) return res.status(502).json({ error: resolved.error });
    if (resolved.notFound) return res.status(404).json({ error: 'Client not found' });
    if (!resolved.messageClientId) {
      return res.status(400).json({ error: 'Client has not linked a mobile account yet' });
    }

    const { data, error } = await supabase.insert('messages', {
      owner_admin_id: req.epixAdminId,
      client_id: resolved.messageClientId,
      content,
      sender_role: 'admin',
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
    if (!isUuid(req.params.clientId)) return res.status(400).json({ error: 'Invalid client id' });
    const resolved = await resolveMessageClientId(req.params.clientId, req.epixAdminId);
    if (resolved.error) return res.status(502).json({ error: resolved.error });
    if (resolved.notFound) return res.status(404).json({ error: 'Client not found' });
    if (!resolved.messageClientId) return res.json({ success: true });

    const { error } = await supabase.update(
      'messages',
      `owner_admin_id=eq.${req.epixAdminId}&client_id=eq.${resolved.messageClientId}&sender_role=eq.client&is_read=eq.false`,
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

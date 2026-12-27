/**
 * Epix BTS & Announcements routes.
 * Source: photographer-dashboard/src/app/dashboard/bts/page.tsx
 * Tables: bts_posts, announcements
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// GET /api/epix/bts — list BTS posts
router.get('/posts', async (req, res) => {
  try {
    const adminId = req.epixAdminId;
    const { data, error } = await supabase.select(
      'bts_posts',
      `select=*&or=(admin_id.eq.${adminId},owner_admin_id.eq.${adminId},created_by.eq.${adminId})&order=created_at.desc&limit=50`
    );
    if (error) return res.status(502).json({ error });
    res.json({ posts: data || [] });
  } catch (err) {
    logger.error('[epix] bts posts error:', err);
    res.status(500).json({ error: 'Failed to load BTS posts' });
  }
});

// POST /api/epix/bts/posts — create a BTS post
router.post('/posts', async (req, res) => {
  try {
    // bts_posts.expires_at is NOT NULL with no default; default to one year out.
    const expiresAt = req.body.expires_at || new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase.insert('bts_posts', {
      ...req.body,
      expires_at: expiresAt,
      created_by: req.epixAdminId,
      admin_id: req.epixAdminId,
      owner_admin_id: req.epixAdminId,
    });
    if (error) return res.status(502).json({ error });
    res.status(201).json({ post: data?.[0] });
  } catch (err) {
    logger.error('[epix] bts create error:', err);
    res.status(500).json({ error: 'Failed to create BTS post' });
  }
});

// GET /api/epix/bts/announcements — list announcements
router.get('/announcements', async (req, res) => {
  try {
    const adminId = req.epixAdminId;
    const { data, error } = await supabase.select(
      'announcements',
      `select=*&or=(created_by_admin.eq.${adminId},created_by.eq.${adminId},owner_admin_id.eq.${adminId},admin_id.eq.${adminId})&order=created_at.desc&limit=50`
    );
    if (error) return res.status(502).json({ error });
    res.json({ announcements: data || [] });
  } catch (err) {
    logger.error('[epix] announcements error:', err);
    res.status(500).json({ error: 'Failed to load announcements' });
  }
});

// POST /api/epix/bts/announcements — create an announcement
router.post('/announcements', async (req, res) => {
  try {
    const { data, error } = await supabase.insert('announcements', {
      ...req.body,
      admin_id: req.epixAdminId,
      owner_admin_id: req.epixAdminId,
      created_by: req.epixAdminId,
      created_by_admin: req.epixAdminId,
      is_active: req.body.is_active ?? true,
      is_published: req.body.is_published ?? true,
    });
    if (error) return res.status(502).json({ error });
    res.status(201).json({ announcement: data?.[0] });
  } catch (err) {
    logger.error('[epix] announcement create error:', err);
    res.status(500).json({ error: 'Failed to create announcement' });
  }
});

module.exports = router;

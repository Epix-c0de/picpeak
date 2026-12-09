/**
 * Epix Bookings routes.
 * Source: photographer-dashboard/src/app/dashboard/bookings/page.tsx
 * Tables: bookings, admin_calendar_availability, notifications, packages, user_profiles
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// GET /api/epix/bookings — list bookings for the authenticated admin
router.get('/', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'bookings',
      'select=*,packages(name,price),user_profiles!bookings_user_id_fkey(name,phone)&order=date.desc'
    );
    if (error) return res.status(502).json({ error });
    res.json({ bookings: data || [] });
  } catch (err) {
    logger.error('[epix] bookings list error:', err);
    res.status(500).json({ error: 'Failed to load bookings' });
  }
});

// POST /api/epix/bookings — create a booking
router.post('/', async (req, res) => {
  try {
    const { data, error } = await supabase.insert('bookings', req.body);
    if (error) return res.status(502).json({ error });
    res.status(201).json({ booking: data?.[0] });
  } catch (err) {
    logger.error('[epix] bookings create error:', err);
    res.status(500).json({ error: 'Failed to create booking' });
  }
});

// PATCH /api/epix/bookings/:id — update status, reschedule, etc.
router.patch('/:id', async (req, res) => {
  try {
    const { data, error } = await supabase.update(
      'bookings',
      `id=eq.${req.params.id}`,
      req.body
    );
    if (error) return res.status(502).json({ error });
    res.json({ booking: data?.[0] });
  } catch (err) {
    logger.error('[epix] bookings update error:', err);
    res.status(500).json({ error: 'Failed to update booking' });
  }
});

// GET /api/epix/bookings/availability — availability calendar data
router.get('/availability', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'admin_calendar_availability',
      'select=*&order=date.asc'
    );
    if (error) return res.status(502).json({ error });
    res.json({ availability: data || [] });
  } catch (err) {
    logger.error('[epix] availability error:', err);
    res.status(500).json({ error: 'Failed to load availability' });
  }
});

// PUT /api/epix/bookings/availability — set a day's availability
router.put('/availability', async (req, res) => {
  try {
    const { admin_id, date, status } = req.body;
    const { data, error } = await supabase.restFetch(
      supabase.restUrl('admin_calendar_availability', `admin_id=eq.${admin_id}&date=eq.${date}`),
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ status }),
      }
    );
    if (error) return res.status(502).json({ error });
    res.json({ availability: data?.[0] });
  } catch (err) {
    logger.error('[epix] availability update error:', err);
    res.status(500).json({ error: 'Failed to update availability' });
  }
});

module.exports = router;

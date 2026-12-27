/**
 * Epix Bookings routes.
 * Source: photographer-dashboard/src/app/dashboard/bookings/page.tsx
 * Tables: bookings, admin_calendar_availability, notifications, packages, user_profiles
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');
const { isUuid, pickFields } = require('../utils/request');

// GET /api/epix/bookings — list bookings for the authenticated admin
router.get('/', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'bookings',
      `select=*,packages(name,price),user_profiles!bookings_user_id_fkey(name,phone)&owner_admin_id=eq.${req.epixAdminId}&order=date.desc`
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
    const booking = pickFields(req.body, ['user_id', 'package_id', 'status', 'date', 'time', 'location', 'notes']);
    if (!isUuid(booking.user_id)) {
      return res.status(400).json({ error: 'A valid client user_id is required' });
    }

    const { data: clientRows, error: clientError } = await supabase.select(
      'clients',
      `select=id&user_id=eq.${booking.user_id}&owner_admin_id=eq.${req.epixAdminId}&limit=1`
    );
    if (clientError) return res.status(502).json({ error: clientError });
    if (!clientRows?.length) return res.status(404).json({ error: 'Client not found' });

    if (booking.package_id) {
      if (!isUuid(booking.package_id)) return res.status(400).json({ error: 'Invalid package_id' });
      const { data: packages, error: packageError } = await supabase.select(
        'packages',
        `select=id&id=eq.${booking.package_id}&owner_admin_id=eq.${req.epixAdminId}&limit=1`
      );
      if (packageError) return res.status(502).json({ error: packageError });
      if (!packages?.length) return res.status(404).json({ error: 'Package not found' });
    }

    const { data, error } = await supabase.insert('bookings', {
      ...booking,
      owner_admin_id: req.epixAdminId,
    });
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
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid booking id' });
    const { data, error } = await supabase.update(
      'bookings',
      `id=eq.${encodeURIComponent(req.params.id)}&owner_admin_id=eq.${req.epixAdminId}`,
      pickFields(req.body, ['status', 'date', 'time', 'location', 'notes', 'package_id'])
    );
    if (error) return res.status(502).json({ error });
    if (!data?.length) return res.status(404).json({ error: 'Booking not found' });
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
      `select=*&admin_id=eq.${req.epixAdminId}&order=date.asc`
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
    const { date, status } = req.body;
    if (!date || !['available', 'busy', 'partial'].includes(status)) {
      return res.status(400).json({ error: 'A valid date and availability status are required' });
    }
    const { data, error } = await supabase.restFetch(
      supabase.restUrl('admin_calendar_availability', `admin_id=eq.${req.epixAdminId}&date=eq.${encodeURIComponent(date)}`),
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ status }),
      }
    );
    if (error) return res.status(502).json({ error });
    let row = data?.[0];
    if (!row) {
      const ins = await supabase.insert('admin_calendar_availability', {
        admin_id: req.epixAdminId,
        date,
        status,
      });
      if (ins.error) return res.status(502).json({ error: ins.error });
      row = ins.data?.[0] || null;
    }
    res.json({ availability: row });
  } catch (err) {
    logger.error('[epix] availability update error:', err);
    res.status(500).json({ error: 'Failed to update availability' });
  }
});

module.exports = router;

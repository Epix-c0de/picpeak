/**
 * Epix Analytics routes.
 * Source: photographer-dashboard overview + admin-app dashboard
 * Tables: galleries, clients, transactions, bookings, user_profiles, admin_settings
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// GET /api/epix/analytics/overview — dashboard stat cards
router.get('/overview', async (req, res) => {
  try {
    const adminId = req.epixAdminId;
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const monthStartISO = monthStart.toISOString();

    const [clientsRes, galleriesRes, revenueRes, monthRes, smsRes, bookingsRes] =
      await Promise.all([
        supabase.select('clients', `select=id&owner_admin_id=eq.${adminId}`),
        supabase.select('galleries', `select=id,is_paid&owner_admin_id=eq.${adminId}`),
        supabase.select(
          'transactions',
          `select=amount&owner_admin_id=eq.${adminId}&status=eq.success`
        ),
        supabase.select(
          'transactions',
          `select=amount&owner_admin_id=eq.${adminId}&status=eq.success&created_at=gte.${monthStartISO}`
        ),
        supabase.select('user_profiles', `select=sms_credits&id=eq.${adminId}`),
        supabase.select(
          'bookings',
          `select=id,status&owner_admin_id=eq.${adminId}&status=in.(pending,confirmed)`
        ),
      ]);

    const galleries = galleriesRes.data || [];
    const revenue = (revenueRes.data || []).reduce((s, r) => s + (r.amount || 0), 0);
    const monthRevenue = (monthRes.data || []).reduce((s, r) => s + (r.amount || 0), 0);
    const bookings = bookingsRes.data || [];

    const queryError = clientsRes.error || galleriesRes.error || revenueRes.error
      || monthRes.error || smsRes.error || bookingsRes.error;
    if (queryError) return res.status(502).json({ error: queryError });

    res.json({
      stats: {
        totalClients: clientsRes.data?.length ?? 0,
        totalGalleries: galleries.length,
        paidGalleries: galleries.filter((g) => g.is_paid).length,
        unpaidGalleries: galleries.filter((g) => !g.is_paid).length,
        totalRevenue: revenue,
        monthRevenue,
        smsCredits: smsRes.data?.[0]?.sms_credits ?? 0,
        pendingBookings: bookings.filter((b) => b.status === 'pending').length,
        confirmedBookings: bookings.filter((b) => b.status === 'confirmed').length,
      },
    });
  } catch (err) {
    logger.error('[epix] analytics overview error:', err);
    res.status(500).json({ error: 'Failed to load analytics' });
  }
});

// GET /api/epix/analytics/recent — recent galleries + clients for the dashboard
router.get('/recent', async (req, res) => {
  try {
    const adminId = req.epixAdminId;

    const [galleriesRes, clientsRes] = await Promise.all([
      supabase.select(
        'galleries',
        `select=id,name,is_paid,price,created_at,access_code,client_id&owner_admin_id=eq.${adminId}&order=created_at.desc&limit=6`
      ),
      supabase.select(
        'clients',
        `select=id,name,phone,created_at&owner_admin_id=eq.${adminId}&order=created_at.desc&limit=5`
      ),
    ]);

    if (galleriesRes.error || clientsRes.error) {
      return res.status(502).json({ error: galleriesRes.error || clientsRes.error });
    }

    const galleries = galleriesRes.data || [];
    const clients = clientsRes.data || [];

    // Resolve client names for the gallery rows
    const clientIds = [...new Set(galleries.map((g) => g.client_id).filter(Boolean))];
    const clientMap = new Map();
    if (clientIds.length > 0) {
      const { data: clientRows } = await supabase.select(
        'clients',
        `select=id,name&id=in.(${clientIds.join(',')})`
      );
      (clientRows || []).forEach((c) => clientMap.set(c.id, c.name));
    }

    res.json({
      galleries: galleries.map((g) => ({
        ...g,
        client_name: clientMap.get(g.client_id) || 'Unknown',
      })),
      clients,
    });
  } catch (err) {
    logger.error('[epix] analytics recent error:', err);
    res.status(500).json({ error: 'Failed to load recent activity' });
  }
});

module.exports = router;

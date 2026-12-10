/**
 * Epix Transactions routes.
 * Source: photographer-dashboard/src/app/dashboard/transactions/page.tsx
 * Tables: transactions, clients, payment_gateways
 */

const express = require('express');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

// GET /api/epix/transactions — M-Pesa transaction ledger
router.get('/', async (req, res) => {
  try {
    const { status, search, limit = 200 } = req.query;
    let query = `select=*,clients(id,name),payment_gateways(shortcode,till_number)&owner_admin_id=eq.${req.epixAdminId}&order=created_at.desc`;
    if (limit) query += `&limit=${parseInt(limit, 10)}`;

    const { data, error } = await supabase.select('transactions', query);
    if (error) return res.status(502).json({ error });

    let rows = data || [];
    if (status && status !== 'all') {
      rows = rows.filter((r) => r.status === status);
    }
    if (search) {
      const q = search.toLowerCase();
      rows = rows.filter(
        (r) =>
          (r.phone_number && r.phone_number.includes(q)) ||
          (r.mpesa_receipt_number && r.mpesa_receipt_number.toLowerCase().includes(q)) ||
          (r.clients?.name && r.clients.name.toLowerCase().includes(q))
      );
    }

    res.json({ transactions: rows });
  } catch (err) {
    logger.error('[epix] transactions list error:', err);
    res.status(500).json({ error: 'Failed to load transactions' });
  }
});

module.exports = router;

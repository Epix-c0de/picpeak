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
    let query = `select=*,clients(id,name)&owner_admin_id=eq.${req.epixAdminId}&order=created_at.desc`;
    if (limit) query += `&limit=${parseInt(limit, 10)}`;

    const { data, error } = await supabase.select('transactions', query);
    if (error) return res.status(502).json({ error });

    let rows = data || [];

    // transactions.payment_gateway_id has no FK declaration, so PostgREST
    // cannot embed payment_gateways. Resolve the gateway rows separately.
    const gatewayIds = [...new Set(rows.map((r) => r.payment_gateway_id).filter(Boolean))];
    const gatewayMap = new Map();
    if (gatewayIds.length > 0) {
      const { data: gateways, error: gatewayError } = await supabase.select(
        'payment_gateways',
        `select=id,shortcode,till_number&id=in.(${gatewayIds.join(',')})`
      );
      if (gatewayError) return res.status(502).json({ error: gatewayError });
      (gateways || []).forEach((g) => gatewayMap.set(g.id, g));
    }
    rows = rows.map((r) => ({
      ...r,
      payment_gateways: gatewayMap.get(r.payment_gateway_id) || null,
    }));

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

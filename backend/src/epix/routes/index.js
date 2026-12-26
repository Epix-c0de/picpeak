/**
 * Epix route aggregator.
 *
 * Mounts every Epix sub-route under /api/epix. Each feature gets its own
 * file; this index just wires them together.
 *
 * Usage in server.js:
 *   app.use('/api/epix', require('./src/epix/routes'));
 */

const express = require('express');
const { requireEpixAuth } = require('../middleware/auth');

const router = express.Router();

// Public version info for the super-admin dashboard update alert.
router.use('/public', require('./public'));

// All other Epix routes require an authenticated admin session.
router.use(requireEpixAuth);

router.use('/auth', require('./auth'));

// Feature routes — one file per feature.
// Each exports an express.Router() with its own endpoints.
router.use('/bookings',      require('./bookings'));
router.use('/packages',      require('./packages'));
router.use('/clients',       require('./clients'));
router.use('/transactions',  require('./transactions'));
router.use('/reviews',       require('./reviews'));
router.use('/bts',           require('./bts'));
router.use('/social',        require('./social'));
router.use('/notifications', require('./notifications'));
router.use('/support',       require('./support'));
router.use('/inbox',         require('./inbox'));
router.use('/sms',           require('./sms'));
router.use('/settings',      require('./settings'));
router.use('/storage',       require('./storage'));
router.use('/analytics',     require('./analytics'));

module.exports = router;

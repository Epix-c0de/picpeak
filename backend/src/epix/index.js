/**
 * Epix feature layer — main entry point.
 *
 * Mounts all Epix routes under /api/epix. Called from server.js with a
 * single app.use() line, same pattern as the bridge's mountBridge().
 *
 * This file is Epix-owned. PicPeak's server.js only gains one import +
 * one mount call — everything else lives under src/epix/.
 *
 * Usage in server.js (after express.json, before CSRF):
 *   const { mountEpix } = require('./src/epix');
 *   mountEpix(app);
 */

const logger = require('../utils/logger');

function mountEpix(app) {
  try {
    const routes = require('./routes');
    app.use('/api/epix', routes);
    logger.info('[epix] feature routes mounted at /api/epix');
  } catch (err) {
    logger.error('[epix] failed to mount feature routes:', err);
    // Don't crash the server — Epix features are additive.
  }
}

module.exports = { mountEpix };

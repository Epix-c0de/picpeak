/**
 * Epix bridge extension root (`src/ext/` — Epix-owned, not upstream).
 *
 * Aggregates the bridge modules and exposes a single `register(app)` that
 * server.js calls once at boot (wrapped in try/catch there so a bridge
 * failure can never take PicPeak down — master plan S7).
 *
 * Mount point: server.js registers this between `express.json` and the
 * shared `/api` CSRF gate, because the primary client is a native app
 * (RN/Capacitor fetch sends no Origin header — the shared gate accepts
 * that too, but it runs *before* we could add our own policy). The bridge
 * therefore applies its own equivalent gate:
 *   - upstream `mutationOriginAllowed` (same helper the shared CSRF uses)
 *   - OR an origin from PICPEAK_BRIDGE_ALLOWED_ORIGINS (comma-separated),
 *     e.g. http://localhost:8082 for browser-mode dev of the admin-app
 *   - JSON content-type enforced on body-bearing mutations (415 otherwise)
 * CORS for the same allow-list is attached here as well; the global /api
 * CORS simply passes disallowed origins through without headers, so the
 * second cors instance can reflect the bridge list.
 *
 * Phase map (PICPEAK_MASTER_PLAN.md):
 *   1. mirror         events → Supabase galleries   [this commit]
 *   2. login-exchange Supabase JWT → admin session  [this commit]
 *   3. mpesa-provider Supabase M-Pesa → PicPeak     [later]
 *   4. sms-notify     PicPeak → Supabase sms_*      [later]
 */

const cors = require('cors');
const logger = require('../utils/logger');
const { mutationOriginAllowed } = require('../utils/requestOrigin');

function bridgeAllowedOrigins() {
  return (process.env.PICPEAK_BRIDGE_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** CORS: upstream allow-list (via shared cors at /api) + bridge env list. */
function bridgeCors() {
  const allowList = bridgeAllowedOrigins();
  return cors({
    origin(origin, callback) {
      if (!origin || allowList.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, false); // no headers; not a hard error
      }
    },
    credentials: true,
    methods: ['POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type']
  });
}

/** Origin + content-type gate (mirrors src/middleware/csrf.js semantics). */
function bridgeGate(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(req.method)) {
    return next();
  }
  const origin = req.headers.origin;
  const allowed =
    mutationOriginAllowed(req) ||
    (origin && bridgeAllowedOrigins().includes(origin));
  if (!allowed) {
    return res.status(403).json({ error: 'Cross-site request rejected' });
  }
  if (req.method === 'OPTIONS') return next(); // preflight handled by bridgeCors
  const contentType = (req.headers['content-type'] || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const hasBody =
    Number(req.headers['content-length']) > 0 ||
    !!req.headers['transfer-encoding'];
  if (hasBody && contentType !== 'application/json' && !contentType.endsWith('+json')) {
    return res.status(415).json({ error: 'Unsupported Content-Type. Use application/json.' });
  }
  next();
}

function register(app) {
  const enabled = process.env.PICPEAK_BRIDGE_ENABLED !== 'false';
  if (!enabled) {
    logger.info('[bridge] disabled via PICPEAK_BRIDGE_ENABLED=false');
    return { enabled: false };
  }

  // Inbound: login exchange (POST-only, body token — see module header).
  const { router } = require('./login-exchange');
  app.use('/api/ext', bridgeCors(), bridgeGate, router);

  if (process.env.PICPEAK_BRIDGE_MIRROR_ENABLED === 'false') {
    logger.info('[bridge] login-exchange mounted; outbound mirror disabled');
    return { enabled: true, mirrorEnabled: false };
  }

  // Outbound: event mirror on a poll interval.
  const mirror = require('./mirror');
  let timer = null;
  let interval = null;
  if (mirror.isConfigured()) {
    const intervalMs = Math.max(
      5,
      parseInt(process.env.PICPEAK_BRIDGE_POLL_INTERVAL || '30', 10) || 30
    ) * 1000;

    const tick = async () => {
      try {
        await mirror.run();
      } catch (err) {
        logger.warn(`[bridge] mirror cycle failed: ${err.message}`);
      }
    };

    // First cycle shortly after boot (not immediately: DB + Supabase may
    // still be settling), then on the interval. unref() so the bridge
    // never keeps a process alive on its own (tests, CLI usage).
    timer = setTimeout(tick, 5000);
    if (typeof timer.unref === 'function') timer.unref();
    interval = setInterval(tick, intervalMs);
    if (typeof interval.unref === 'function') interval.unref();

    logger.info(
      `[bridge] enabled: mirror every ${intervalMs / 1000}s, login-exchange mounted`
    );
    return {
      enabled: true,
      stop: () => {
        clearTimeout(timer);
        clearInterval(interval);
      }
    };
  }

  logger.info(
    '[bridge] login-exchange mounted; mirror idle (PICPEAK_SUPABASE_* not set)'
  );
  return { enabled: true };
}

module.exports = { register };

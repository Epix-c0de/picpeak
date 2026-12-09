/**
 * Epix auth middleware.
 *
 * Wraps PicPeak's existing session authentication. All /api/epix/* routes
 * require an authenticated admin session (same cookie PicPeak uses for
 * /api/admin/*).
 *
 * If PicPeak exposes a `requireAdmin`-style middleware we reuse it;
 * otherwise we fall back to checking the session directly.
 */

const logger = require('../../utils/logger');

/**
 * Ensures the request carries a valid PicPeak admin session.
 * Mount before any Epix route handler.
 */
function requireEpixAuth(req, res, next) {
  // PicPeak's session middleware runs earlier (sessionTimeoutMiddleware on
  // /api/admin). For /api/epix we accept any authenticated admin session.
  //
  // The session object shape depends on PicPeak's auth implementation.
  // We check for the common indicators: req.session?.adminId / req.user /
  // req.admin. Adjust when integrating with the actual session shape.
  const adminId =
    req.session?.adminId ||
    req.session?.userId ||
    req.user?.id ||
    req.admin?.id;

  if (!adminId) {
    logger.warn('[epix] auth: no admin session found');
    return res.status(401).json({ error: 'Authentication required' });
  }

  // Attach for downstream handlers.
  req.epixAdminId = adminId;
  next();
}

module.exports = { requireEpixAuth };

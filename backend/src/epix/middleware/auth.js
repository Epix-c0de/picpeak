/**
 * Epix uses Supabase Auth independently of PicPeak's local admin session.
 */

const logger = require('../../utils/logger');
const supabase = require('../services/supabase');

/**
 * Validates the Supabase access token and checks the authoritative profile
 * role using the backend-only service-role client.
 */
async function requireEpixAuth(req, res, next) {
  const authorization = typeof req.get === 'function'
    ? req.get('authorization')
    : req.headers?.authorization;
  const match = typeof authorization === 'string'
    ? authorization.match(/^Bearer\s+([^\s]+)$/i)
    : null;

  if (!match) {
    return res.status(401).json({ error: 'Supabase access token required' });
  }

  if (!supabase.isAuthConfigured()) {
    logger.error('[epix] auth: Supabase Auth configuration is incomplete');
    return res.status(503).json({ error: 'Supabase Auth is not configured' });
  }

  try {
    const authResult = await supabase.getAuthUser(match[1]);
    if (authResult.error || !authResult.data) {
      if (authResult.status === 503) {
        logger.error('[epix] auth: Supabase token verification is unavailable');
      }
      return res.status(authResult.status || 503).json({ error: authResult.error });
    }

    const profileResult = await supabase.select(
      'user_profiles',
      `select=id,role&id=eq.${encodeURIComponent(authResult.data.id)}&limit=1`
    );
    if (profileResult.error) {
      logger.error('[epix] auth: failed to load verified user role');
      return res.status(503).json({ error: 'Unable to verify account role' });
    }

    const profile = profileResult.data?.[0];
    if (!profile || !['admin', 'super_admin'].includes(profile.role)) {
      return res.status(403).json({ error: 'Epix admin access required' });
    }

    req.epixUser = {
      id: authResult.data.id,
      email: authResult.data.email,
      role: profile.role,
    };
    req.epixAdminId = authResult.data.id;
    return next();
  } catch (err) {
    logger.error('[epix] auth verification error:', err);
    return res.status(503).json({ error: 'Unable to verify Supabase session' });
  }
}

module.exports = { requireEpixAuth };

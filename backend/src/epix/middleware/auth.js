/**
 * Epix API auth.
 *
 * Publishes the feature pages inside PicPeak's admin dashboard, so the primary
 * credential is PicPeak's own admin session cookie/JWT — the same login that
 * opens /admin/*. The admin's email is mapped to the Supabase `user_profiles`
 * row that owns the photographer data. A Supabase access token is still
 * accepted as a fallback for standalone clients.
 */

const jwt = require('jsonwebtoken');
const logger = require('../../utils/logger');
const supabase = require('../services/supabase');
const sessionAccess = require('../../services/sessionAccessService');

const EPIX_ROLES = ['admin', 'super_admin'];

function bearerToken(req) {
  const authorization = typeof req.get === 'function'
    ? req.get('authorization')
    : req.headers?.authorization;
  const match = typeof authorization === 'string'
    ? authorization.match(/^Bearer\s+([^\s]+)$/i)
    : null;
  return match ? match[1] : null;
}

/**
 * Try to authenticate the request as a PicPeak admin session (header or
 * admin_token cookie) and resolve the matching Supabase profile by email.
 * Returns null when no PicPeak admin token is present or the token is not a
 * valid admin session.
 */
async function resolvePicPeakAdmin(req) {
  const tokens = [];
  const bearer = bearerToken(req);
  if (bearer) tokens.push(bearer);
  if (req.cookies?.admin_token) tokens.push(req.cookies.admin_token);

  for (const token of tokens) {
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET, {
        algorithms: ['HS256'],
        issuer: 'picpeak-auth',
      });
    } catch {
      continue; // not a PicPeak admin token — try the next candidate
    }
    if (!decoded || decoded.type !== 'admin') continue;

    let admin;
    try {
      admin = await sessionAccess.admin(decoded, { includeProfile: false });
    } catch (err) {
      return { error: err.message || 'Admin session is no longer valid', status: 401 };
    }
    if (!admin?.email) {
      return { error: 'Admin account has no email address', status: 403 };
    }

    const email = String(admin.email).trim().toLowerCase();
    const profileResult = await supabase.select(
      'user_profiles',
      `select=id,role,email&email=ilike.${encodeURIComponent(email)}&limit=1`
    );
    if (profileResult.error) {
      logger.error('[epix] auth: failed to resolve profile for admin email');
      return { error: 'Unable to verify account role', status: 503 };
    }
    let profile = profileResult.data?.[0];

    // PicPeak admin accounts live in PicPeak's own admin_users table and are
    // not required to exist in Supabase Auth. When no profile matches the
    // admin email, fall back to the configured studio owner profile so the
    // single PicPeak login opens the studio's existing data.
    if (!profile) {
      const fallbackId = (process.env.EPIX_FALLBACK_ADMIN_ID || '').trim();
      if (fallbackId) {
        const fallbackResult = await supabase.select(
          'user_profiles',
          `select=id,role,email&id=eq.${encodeURIComponent(fallbackId)}&limit=1`
        );
        if (fallbackResult.error) {
          logger.error('[epix] auth: failed to resolve fallback profile');
          return { error: 'Unable to verify account role', status: 503 };
        }
        profile = fallbackResult.data?.[0];
      }
    }
    if (!profile) {
      return { error: 'No photographer profile is linked to this admin account', status: 403 };
    }
    if (!EPIX_ROLES.includes(profile.role)) {
      return { error: 'Admin access required', status: 403 };
    }

    return {
      user: {
        id: profile.id,
        email: profile.email || admin.email,
        role: profile.role,
      },
    };
  }

  return null;
}

/**
 * Validates a Supabase access token and checks the authoritative profile role
 * using the backend-only service-role client.
 */
async function resolveSupabaseToken(req) {
  const token = bearerToken(req);
  if (!token) return { error: 'Authentication required', status: 401 };

  if (!supabase.isAuthConfigured()) {
    logger.error('[epix] auth: Supabase Auth configuration is incomplete');
    return { error: 'Supabase Auth is not configured', status: 503 };
  }

  const authResult = await supabase.getAuthUser(token);
  if (authResult.error || !authResult.data) {
    if (authResult.status === 503) {
      logger.error('[epix] auth: Supabase token verification is unavailable');
    }
    return { error: authResult.error, status: authResult.status || 503 };
  }

  const profileResult = await supabase.select(
    'user_profiles',
    `select=id,role,email&id=eq.${encodeURIComponent(authResult.data.id)}&limit=1`
  );
  if (profileResult.error) {
    logger.error('[epix] auth: failed to load verified user role');
    return { error: 'Unable to verify account role', status: 503 };
  }

  const profile = profileResult.data?.[0];
  if (!profile || !EPIX_ROLES.includes(profile.role)) {
    return { error: 'Admin access required', status: 403 };
  }

  return {
    user: {
      id: authResult.data.id,
      email: authResult.data.email || profile.email,
      role: profile.role,
    },
  };
}

async function requireEpixAuth(req, res, next) {
  try {
    if (supabase.isConfigured()) {
      const adminResult = await resolvePicPeakAdmin(req);
      if (adminResult?.user) {
        req.epixUser = adminResult.user;
        req.epixAdminId = adminResult.user.id;
        return next();
      }
      if (adminResult?.error) {
        return res.status(adminResult.status || 401).json({ error: adminResult.error });
      }
    }

    const tokenResult = await resolveSupabaseToken(req);
    if (tokenResult?.user) {
      req.epixUser = tokenResult.user;
      req.epixAdminId = tokenResult.user.id;
      return next();
    }
    return res.status(tokenResult.status || 401).json({ error: tokenResult.error });
  } catch (err) {
    logger.error('[epix] auth verification error:', err);
    return res.status(503).json({ error: 'Unable to verify session' });
  }
}

module.exports = { requireEpixAuth };

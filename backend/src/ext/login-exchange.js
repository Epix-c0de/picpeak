/**
 * Inbound login exchange: Supabase JWT → PicPeak admin session.
 *
 * The admin-app and super-admin-dashboard authenticate against Supabase
 * (the identity system of record). To hand a photographer into PicPeak's
 * admin UI without a second password, the native apps call:
 *
 *   POST /api/ext/login-exchange   { access_token: "<supabase jwt>" }
 *
 * with the Supabase token in the body (not a header) so PicPeak's CSRF
 * middleware sees a plain JSON request with no cross-site Origin. The
 * handler verifies the token against Supabase's JWKS, resolves the matching
 * `admin_users` row by email, and responds with a minted PicPeak admin
 * JWT — the same claims/cookie shape PicPeak's own login issues (see
 * `establishAdminSession` in src/routes/auth.js), so every existing admin
 * route, cookie flag and `issuer: 'picpeak-auth'` check works unchanged.
 *
 * Security (master plan S7):
 *  - RS256 signature verified against Supabase's published JWKS — never a
 *    decoded-blind token, never a symmetric secret shared across systems.
 *    Node's crypto imports the JWK directly; no extra dependency.
 *  - Only `role in ('admin','super_admin')` profiles are exchangeable —
 *    a client token gets 403, not a customer session.
 *  - Missing/invalid token → 401 with a generic message (no user probing).
 *  - Cookie flags/longevity come from setAdminAuthCookie exactly as a
 *    normal login would (rememberMe → 30d token + matching max-age).
 *  - Rate limiting rides the existing global limiter; body-token POST
 *    needs no custom Origin rules.
 *
 * Upstream-identical note: Epix-owned (`src/ext/`), touches only stable
 * surfaces (db, tokenUtils, routeHelpers, logger).
 */

const jwt = require('jsonwebtoken');
const { createPublicKey } = require('crypto');
const { db } = require('../database/db');
const logger = require('../utils/logger');
const { setAdminAuthCookie } = require('../utils/tokenUtils');

const SUPABASE_URL = (process.env.PICPEAK_SUPABASE_URL || '').replace(/\/+$/, '');
const SERVICE_ROLE_KEY = process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY;

// JWKS cache: one fetch per key rotation. Refreshed once on unknown kid
// (token signed with a rotated key we haven't seen yet).
const JWKS_TTL_MS = 10 * 60 * 1000;
let jwksCache = { keys: [], fetchedAt: 0 };

async function fetchJwks(force = false) {
  if (!SUPABASE_URL) throw new Error('PICPEAK_SUPABASE_URL not configured');
  const fresh = Date.now() - jwksCache.fetchedAt < JWKS_TTL_MS;
  if (!force && fresh && jwksCache.keys.length) return jwksCache.keys;

  const res = await fetch(`${SUPABASE_URL}/auth/v1/.well-known/jwks.json`);
  if (!res.ok) throw new Error(`JWKS fetch failed (${res.status})`);
  const body = await res.json();
  if (!Array.isArray(body.keys) || body.keys.length === 0) {
    throw new Error('JWKS contains no keys');
  }
  jwksCache = { keys: body.keys, fetchedAt: Date.now() };
  return jwksCache.keys;
}

/**
 * Verify a Supabase access token (RS256 + issuer). Returns the verified
 * payload or throws — callers map any throw to 401/503, never to 500.
 * @param {string} token
 */
async function verifySupabaseToken(token) {
  const decoded = jwt.decode(token, { complete: true });
  if (!decoded?.header?.kid) throw new Error('token missing kid header');

  let keys = await fetchJwks();
  let jwk = keys.find((k) => k.kid === decoded.header.kid);
  if (!jwk) {
    // Unknown kid: the project may have rotated keys since our cache fill.
    keys = await fetchJwks(true);
    jwk = keys.find((k) => k.kid === decoded.header.kid);
    if (!jwk) throw new Error('no JWKS key matches token kid');
  }

  // RSA JWK → KeyObject; jsonwebtoken accepts a KeyObject as the key.
  const key = createPublicKey({ key: jwk, format: 'jwk' });
  return jwt.verify(token, key, {
    algorithms: ['RS256'],
    issuer: `${SUPABASE_URL}/auth/v1`
  });
}

/** Resolve the Supabase profile for the token's subject; null when absent. */
async function findProfile(userId) {
  const url =
    `${SUPABASE_URL}/rest/v1/user_profiles?id=eq.${encodeURIComponent(userId)}` +
    `&select=id,email,role`;
  const res = await fetch(url, {
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`
    }
  });
  if (!res.ok) throw new Error(`profile lookup failed (${res.status})`);
  const body = await res.json();
  return Array.isArray(body) ? body[0] || null : body;
}

/**
 * POST /api/ext/login-exchange
 *
 * Body: { access_token: string }
 * 200:  { success: true, user: {...}, token } + Set-Cookie admin session
 * 400:  no access_token in body
 * 401:  invalid/expired/unverifiable token
 * 403:  valid token but not staff, or no matching PicPeak admin
 * 503:  bridge not configured
 */
async function loginExchange(req, res) {
  const token = req.body?.access_token;
  if (!token || typeof token !== 'string') {
    return res.status(400).json({ error: 'access_token is required' });
  }

  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    logger.warn(
      '[bridge] login-exchange: PICPEAK_SUPABASE_URL / SERVICE_ROLE_KEY not configured'
    );
    return res.status(503).json({ error: 'Login exchange is not configured' });
  }

  // 1. Verify signature + issuer with Supabase's JWKS.
  let payload;
  try {
    payload = await verifySupabaseToken(token);
  } catch (err) {
    logger.warn(`[bridge] login-exchange: token rejected (${err.message})`);
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  const userId = payload.sub;
  if (!userId) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  // 2. Profile must be staff.
  let profile;
  try {
    profile = await findProfile(userId);
  } catch (err) {
    logger.warn(`[bridge] login-exchange: profile lookup failed (${err.message})`);
    return res.status(502).json({ error: 'Could not verify account' });
  }
  if (!profile || !['admin', 'super_admin'].includes(profile.role)) {
    return res.status(403).json({ error: 'Admin access required' });
  }

  // 3. Resolve the local admin row by email — Supabase email is the join
  //    key (identity map: Supabase owns identity, PicPeak owns the gallery
  //    admin account). Case-insensitive: providers normalize differently.
  const email = String(profile.email || payload.email || '').toLowerCase();
  if (!email) {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const admin = await db('admin_users')
    .leftJoin('roles', 'roles.id', 'admin_users.role_id')
    .whereRaw('LOWER(admin_users.email) = ?', [email])
    .first(
      'admin_users.id',
      'admin_users.username',
      'admin_users.type',
      'roles.name as role_name'
    );

  if (!admin) {
    // Staff in Supabase with no PicPeak account: refuse rather than
    // auto-provision — account provisioning belongs to the S4 owner
    // mapping, and silent creation would bypass onboarding.
    logger.warn(`[bridge] login-exchange: no PicPeak admin for ${email}`);
    return res.status(403).json({ error: 'No PicPeak admin account for this user' });
  }

  // 4. Mint the exact session shape establishAdminSession produces
  //    (auth.js:75): same claims, rememberMe window, issuer and cookie.
  const rememberMe = true;
  const minted = jwt.sign(
    {
      id: admin.id,
      username: admin.username,
      type: 'admin',
      role: admin.role_name,
      ip: req.ip || req.connection?.remoteAddress || '',
      loginTime: Date.now(),
      rememberMe
    },
    process.env.JWT_SECRET,
    {
      expiresIn: rememberMe ? '30d' : '24h',
      issuer: 'picpeak-auth'
    }
  );

  setAdminAuthCookie(res, minted, { rememberMe });

  logger.info(
    `[bridge] login-exchange: ${admin.username} session minted via Supabase`
  );

  return res.json({
    success: true,
    token: minted,
    user: {
      id: admin.id,
      username: admin.username,
      type: 'admin',
      role: admin.role_name
    }
  });
}

/** Express router: POST /api/ext/login-exchange */
const router = require('express').Router();
router.post('/login-exchange', loginExchange);

module.exports = { router, loginExchange, verifySupabaseToken };

/**
 * Epix Social routes.
 * Source: photographer-dashboard/src/app/dashboard/social/page.tsx
 * Tables: social_connections, social_shares
 * Edge Functions: social-connect, social-callback, share-instagram,
 *                share-facebook, share-tiktok
 *
 * Connect builds a signed OAuth state for the dashboard (browser) flow and
 * hands back the provider URL. The mobile apps call `social-connect` directly.
 * Both sign with the same algorithm so `social-callback` can prove which
 * server issued a given state — see supabase/functions/_shared/oauth-state.ts.
 */

const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const supabase = require('../services/supabase');
const logger = require('../../utils/logger');

const PLATFORMS = ['instagram', 'facebook', 'tiktok'];
const PLATFORM_SETTING_KEYS = 'facebook_app_id,facebook_app_secret,tiktok_client_key,tiktok_client_secret';
/** Mirrors STATE_TTL_SECONDS in _shared/oauth-state.ts. */
const STATE_TTL_SECONDS = 600;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function stateSecret() {
  const secret = process.env.SOCIAL_STATE_SECRET || process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY || '';
  if (!secret) throw new Error('State signing secret is not configured');
  return secret;
}

/**
 * Byte-compatible with signState() in _shared/oauth-state.ts:
 *   base64url(json) + "." + base64url(HMAC-SHA256(secret, base64url(json)))
 * Key order matters — Deno spreads {sub, platform, client} then appends iat/exp.
 */
function signState({ sub, platform, client }) {
  const iat = Math.floor(Date.now() / 1000);
  const payload = JSON.stringify({ sub, platform, client, iat, exp: iat + STATE_TTL_SECONDS });
  const body = Buffer.from(payload, 'utf8').toString('base64url');
  const signature = crypto.createHmac('sha256', stateSecret()).update(body, 'utf8').digest('base64url');
  return `${body}.${signature}`;
}

async function readOAuthSettings() {
  const { data, error } = await supabase.select(
    'platform_settings',
    `select=key,value&key=in.(${PLATFORM_SETTING_KEYS})`,
  );
  if (error) throw new Error(typeof error === 'string' ? error : error?.message || 'settings read failed');
  const config = {};
  (data || []).forEach((row) => {
    if (row.key) config[row.key] = row.value || '';
  });
  return config;
}

function callbackBase() {
  const base = (process.env.PICPEAK_SUPABASE_URL || process.env.SUPABASE_URL || '').replace(/\/$/, '');
  if (!base) throw new Error('Supabase URL is not configured');
  return `${base}/functions/v1/social-callback`;
}

/**
 * The dashboard flow only works if the callback function is deployed; catching
 * that here turns a dead redirect after the consent screen into a clear error.
 */
async function callbackIsDeployed() {
  try {
    const res = await fetch(callbackBase(), { method: 'POST', signal: AbortSignal.timeout(3000) });
    // Deployed functions answer 4xx/5xx to a bad body; an undeployed one 404s.
    return res.status !== 404;
  } catch {
    return true; // transient network trouble — do not block the flow on it
  }
}

// GET /api/epix/social/connections — list social connections
router.get('/connections', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'social_connections',
      `select=id,photographer_id,platform,profile_id,profile_name,profile_url,is_active,created_at,updated_at&photographer_id=eq.${req.epixAdminId}&order=created_at.desc`,
    );
    if (error) return res.status(502).json({ error });
    res.json({ connections: data || [] });
  } catch (err) {
    logger.error('[epix] social connections error:', err);
    res.status(500).json({ error: 'Failed to load social connections' });
  }
});

// POST /api/epix/social/connect — start an OAuth round trip
router.post('/connect', async (req, res) => {
  try {
    const platform = typeof req.body?.platform === 'string' ? req.body.platform.trim().toLowerCase() : '';
    if (!PLATFORMS.includes(platform)) {
      return res.status(400).json({ error: 'Unsupported platform' });
    }

    // Photographer identity comes from the verified session, never the body.
    const photographerId = req.epixAdminId;
    if (!UUID_RE.test(photographerId || '')) {
      return res.status(403).json({ error: 'No photographer profile is linked to this account' });
    }

    if (!(await callbackIsDeployed())) {
      return res.status(503).json({
        error: 'Social sign-in callback is not deployed yet. Deploy social-connect and social-callback first.',
        code: 'SOCIAL_CALLBACK_NOT_DEPLOYED',
      });
    }

    const config = await readOAuthSettings();
    const redirectUri = callbackBase();
    const state = signState({ sub: photographerId, platform, client: 'web' });

    let authUrl = '';
    if (platform === 'instagram' || platform === 'facebook') {
      if (!config.facebook_app_id) {
        return res.status(400).json({
          error: 'Facebook App ID not configured. Set it in platform settings under Social OAuth.',
        });
      }
      const scopes = platform === 'instagram'
        ? 'instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement'
        : 'pages_manage_posts,pages_show_list,pages_read_engagement';
      authUrl =
        `https://www.facebook.com/v17.0/dialog/oauth?client_id=${encodeURIComponent(config.facebook_app_id)}` +
        `&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scopes)}` +
        `&state=${encodeURIComponent(state)}&response_type=code`;
    } else {
      if (!config.tiktok_client_key) {
        return res.status(400).json({
          error: 'TikTok Client Key not configured. Set it in platform settings under Social OAuth.',
        });
      }
      authUrl =
        `https://www.tiktok.com/v2/auth/authorize/?client_key=${encodeURIComponent(config.tiktok_client_key)}` +
        `&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent('user.info.basic,video.publish')}` +
        `&state=${encodeURIComponent(state)}`;
    }

    logger.info(`[epix] social connect started for ${photographerId} on ${platform}`);
    res.json({ url: authUrl });
  } catch (err) {
    logger.error('[epix] social connect error:', err);
    res.status(500).json({ error: err?.message || 'Failed to start social connection' });
  }
});

// POST /api/epix/social/disconnect — deactivate a stored connection
router.post('/disconnect', async (req, res) => {
  try {
    const platform = typeof req.body?.platform === 'string' ? req.body.platform.trim().toLowerCase() : '';
    if (!PLATFORMS.includes(platform)) {
      return res.status(400).json({ error: 'Unsupported platform' });
    }

    const { data, error } = await supabase.update(
      'social_connections',
      `photographer_id=eq.${req.epixAdminId}&platform=eq.${platform}&is_active=eq.true&limit=1`,
      { is_active: false, access_token: null, updated_at: new Date().toISOString() },
    );
    if (error) return res.status(502).json({ error });
    if (!data?.length) return res.status(404).json({ error: 'No active connection for that platform' });

    logger.info(`[epix] social disconnected for ${req.epixAdminId} on ${platform}`);
    res.json({ success: true });
  } catch (err) {
    logger.error('[epix] social disconnect error:', err);
    res.status(500).json({ error: 'Failed to disconnect' });
  }
});

// GET /api/epix/social/shares — share history
router.get('/shares', async (req, res) => {
  try {
    const { data, error } = await supabase.select(
      'social_shares',
      `select=*&photographer_id=eq.${req.epixAdminId}&order=created_at.desc&limit=100`,
    );
    if (error) return res.status(502).json({ error });
    res.json({ shares: data || [] });
  } catch (err) {
    logger.error('[epix] social shares error:', err);
    res.status(500).json({ error: 'Failed to load share history' });
  }
});

module.exports = router;

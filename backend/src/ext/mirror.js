/**
 * Outbound mirror: PicPeak events → Supabase `galleries`.
 *
 * The bridge is the whole point of the Epix split-brain architecture:
 * Supabase owns identity, bookings and the admin apps' data; PicPeak owns
 * galleries and photos on its own DB + S3. This module makes every PicPeak
 * event visible to the super-admin dashboard and the admin-app by upserting
 * one `galleries` row per event, keyed by `picpeak_event_id`.
 *
 * Design notes:
 *  - Poll-based: PicPeak's server is LAN-only (no inbound), so we pull the
 *    local change set on a schedule and push it out (master plan S7).
 *  - Change-sync, not heartbeat: `picpeak_synced_at` is only touched when
 *    the row's content actually changed, so a no-op poll is free and the
 *    dashboard can trust the timestamp.
 *  - Service-role key: mirror writes bypass RLS. Read visibility is an RLS
 *    concern (`Staff can view all galleries`, migration 20261207000001) —
 *    never weaken that here.
 *  - NOT NULL identity: live `galleries` requires owner_admin_id,
 *    created_by_admin_id and client_id. Until Supabase profiles carry a
 *    PicPeak external id (owner mapping, S4+), rows are owned by a fixed
 *    bridge service profile (BRIDGE_ADMIN_ID) and clients are upserted per
 *    PicPeak customer (email → name+phone → fixed fallback client).
 *  - Lifecycle lives in `picpeak_status` (draft|published|archived|expired)
 *    because the live galleries table has no status column of its own;
 *    `is_active`/`is_paid` mirror PicPeak's flags for app-side behavior.
 *
 * Upstream-identical note: this file lives in `src/ext/` (Epix-owned). The
 * PicPeak touchpoints it uses (db, shareLinkService, logger) are stable.
 */

const crypto = require('crypto');
const { db } = require('../database/db');
const logger = require('../utils/logger');
const { buildShareLinkVariants } = require('../services/shareLinkService');

const SUPABASE_URL = (process.env.PICPEAK_SUPABASE_URL || '').replace(/\/+$/, '');
const SERVICE_ROLE_KEY = process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY;
const BATCH_SIZE = Math.max(
  1,
  parseInt(process.env.PICPEAK_BRIDGE_BATCH_SIZE || '100', 10) || 100
);

// Fixed identities for bridge-created rows (valid UUID shape, deliberately
// not random so upserts stay idempotent across restarts and hosts).
const BRIDGE_ADMIN_ID = 'e0000000-0000-4000-8000-000000000001';
const BRIDGE_CLIENT_ID = 'e0000000-0000-4000-8000-000000000002';

/** The only env the outbound mirror needs. Missing config disables it. */
function isConfigured() {
  return Boolean(SUPABASE_URL && SERVICE_ROLE_KEY);
}

function tablesUrl(table) {
  return `${SUPABASE_URL}/rest/v1/${table}`;
}

function authHeaders(prefer) {
  const headers = {
    apikey: SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json'
  };
  if (prefer) headers.Prefer = prefer;
  return headers;
}

/** Minimal fetch wrapper so tests can stub the network at one seam. */
async function restFetch(url, init) {
  const res = await fetch(url, init);
  const text = await res.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!res.ok) {
    const message =
      (body && body.message) || (typeof body === 'string' && body) || res.statusText;
    const err = new Error(
      `${init.method || 'GET'} ${url.split('?')[0]} failed (${res.status}): ${message}`
    );
    err.status = res.status;
    return { data: null, error: err };
  }
  return { data: body, error: null };
}

async function restGet(query) {
  // Callers pass `table?params…`; the table is part of the query string.
  const { data, error } = await restFetch(`${SUPABASE_URL}/rest/v1/${query}`, {
    method: 'GET',
    headers: authHeaders()
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

async function restPost(table, payload) {
  const { error } = await restFetch(tablesUrl(table), {
    method: 'POST',
    headers: authHeaders('return=representation'),
    body: JSON.stringify(payload)
  });
  if (error) throw error;
  return true;
}

async function restPatch(table, query, payload) {
  const { error } = await restFetch(`${tablesUrl(table)}?${query}`, {
    method: 'PATCH',
    headers: authHeaders('return=minimal'),
    body: JSON.stringify(payload)
  });
  if (error) throw error;
  return true;
}

// ── bridge identity rows (sentinel profile + fallback client) ────────

let bridgeRowsReady = null;

/**
 * Ensure the two fixed rows exist: the bridge service profile (owner of
 * every mirrored gallery/client) and the fallback client for events with
 * no customer info. Cached per process; a failure clears the cache so the
 * next cycle retries.
 */
async function ensureBridgeRows() {
  if (!bridgeRowsReady) {
    bridgeRowsReady = (async () => {
      const now = new Date().toISOString();
      const [profiles, clients] = await Promise.all([
        restGet(`user_profiles?id=eq.${BRIDGE_ADMIN_ID}&select=id`),
        restGet(`clients?id=eq.${BRIDGE_CLIENT_ID}&select=id`)
      ]);
      if (profiles.length === 0) {
        await restPost('user_profiles', {
          id: BRIDGE_ADMIN_ID,
          role: 'admin',
          name: 'Epix PicPeak Bridge',
          email: 'picpeak-bridge@epix.local',
          phone_verified: false,
          profile_complete: true,
          subscription_status: 'inactive',
          is_lifetime: false,
          allow_original_download: false,
          is_suspended: false,
          created_at: now,
          updated_at: now
        });
        logger.info('[bridge] mirror: created bridge service profile');
      }
      if (clients.length === 0) {
        await restPost('clients', {
          id: BRIDGE_CLIENT_ID,
          owner_admin_id: BRIDGE_ADMIN_ID,
          name: 'PicPeak (no client)',
          total_paid: 0,
          created_at: now,
          updated_at: now
        });
        logger.info('[bridge] mirror: created fallback client row');
      }
    })().catch((err) => {
      bridgeRowsReady = null;
      throw err;
    });
  }
  return bridgeRowsReady;
}

// ── client resolution (PicPeak customer → Supabase clients row) ──────

/**
 * Find-or-create the `clients` row for an event's customer. Dedupe order:
 * email (strongest), then name+phone, then the fixed fallback client.
 * A per-run cache keeps one customer with many events to a single lookup.
 *
 * @returns {Promise<string>} client uuid
 */
async function ensureClientFor(event, cache) {
  const name = event.customer_name || null;
  const email = event.customer_email || null;
  const phone = event.customer_phone || null;

  if (!name && !email && !phone) return BRIDGE_CLIENT_ID;

  const key = (email || `${name}|${phone || ''}`).toLowerCase();
  if (cache.has(key)) return cache.get(key);

  const eq = (v) => encodeURIComponent(v); // encode everything but the operators
  let rows = [];
  if (email) {
    rows = await restGet(
      `clients?owner_admin_id=eq.${BRIDGE_ADMIN_ID}&email=eq.${eq(email)}&select=id`
    );
  }
  if (rows.length === 0 && name) {
    const phoneClause = phone ? `&phone=eq.${eq(phone)}` : '&phone=is.null';
    rows = await restGet(
      `clients?owner_admin_id=eq.${BRIDGE_ADMIN_ID}&name=eq.${eq(name)}${phoneClause}&select=id`
    );
  }

  let clientId;
  if (rows.length > 0) {
    clientId = rows[0].id;
  } else {
    const now = new Date().toISOString();
    const created = await restPostWithReturn('clients', {
      owner_admin_id: BRIDGE_ADMIN_ID,
      name: name || email || 'PicPeak Client',
      phone,
      email,
      total_paid: 0,
      created_at: now,
      updated_at: now
    });
    clientId = created.id;
    logger.info(`[bridge] mirror: created client row for ${email || name}`);
  }

  cache.set(key, clientId);
  return clientId;
}

/** POST and return the inserted row (needs return=representation). */
async function restPostWithReturn(table, payload) {
  const { data, error } = await restFetch(tablesUrl(table), {
    method: 'POST',
    headers: authHeaders('return=representation'),
    body: JSON.stringify(payload)
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || !row.id) throw new Error(`${table} insert returned no id`);
  return row;
}

// ── local reads ──────────────────────────────────────────────────────

/**
 * Fetch recent events with live photo counts, newest-first.
 * @param {number} limit
 */
async function fetchRecentEvents(limit) {
  const rows = await db('events')
    .leftJoin('photos', function () {
      this.on('photos.event_id', 'events.id');
    })
    .groupBy('events.id')
    .orderBy('events.created_at', 'desc')
    .limit(limit)
    .select(
      'events.id',
      'events.slug',
      'events.event_name',
      'events.event_date',
      'events.event_type',
      'events.customer_name',
      'events.customer_email',
      'events.customer_phone',
      'events.share_link',
      'events.share_token',
      'events.is_active',
      'events.is_archived',
      'events.is_draft',
      'events.expires_at',
      'events.created_at',
      'events.updated_at',
      db.raw('COUNT(photos.id) AS photo_count'),
      db.raw('COALESCE(SUM(photos.size_bytes), 0) AS total_size_bytes')
    );
  return rows;
}

// ── mapping (pure — unit-tested without touching either database) ────

/**
 * Absolute public share URL for an event (share_token form).
 *
 * Async on purpose: upstream's buildShareLinkVariants is an async function
 * (it reads the short-URLs flag from app_settings and the frontend base
 * URL through db). Awaiting it here is mandatory — destructuring the
 * returned promise would silently yield undefined AND leak an unhandled
 * rejection whenever the event has no share token (the upstream helper
 * throws in that case), which on Node >=15 terminates the process.
 * Failures fall back to the stored relative share_link, then null — a
 * cosmetic field must never break a mirror cycle.
 */
async function resolveShareUrl(event) {
  try {
    const { shareUrl } = await buildShareLinkVariants({
      slug: event.slug,
      shareToken: event.share_token
    });
    return shareUrl || event.share_link || null;
  } catch {
    return event.share_link || null;
  }
}

/** Sync fallback used by the pure mapper when no URL was pre-resolved. */
function shareUrlFor(event) {
  return event.share_link || null;
}

/** Stable access code: PicPeak's share token, else random (insert-only). */
function accessCodeFor(event) {
  if (event.share_token) return String(event.share_token);
  return crypto.randomBytes(16).toString('hex');
}

/**
 * PicPeak lifecycle → mirror vocabulary.
 * archived > draft > expired > published > (inactive → draft)
 */
function deriveStatus(event) {
  if (event.is_archived) return 'archived';
  if (event.is_draft) return 'draft';
  if (event.expires_at && Date.parse(event.expires_at) < Date.now()) return 'expired';
  if (event.is_active) return 'published';
  return 'draft';
}

/**
 * Map one PicPeak event row to the Supabase `galleries` shape.
 *
 * @param {object} event a `fetchRecentEvents` row
 * @param {object} [opts]
 * @param {string} [opts.clientId] resolved clients uuid
 * @param {string} [opts.nowIso] injectable clock (tests)
 * @param {string} [opts.shareUrl] absolute share URL pre-resolved by the
 *                   caller (run() awaits resolveShareUrl); absent →
 *                   sync fallback to the stored relative share_link
 * @returns {object} payload for POST (insert) — PATCH omits access_code
 *                   and created_at (see patchPayloadFor)
 */
function mapEventToGallery(event, { clientId, nowIso, shareUrl } = {}) {
  const now = nowIso || new Date().toISOString();
  const status = deriveStatus(event);
  const photoCount = Number(event.photo_count) || 0;
  const isDraft = status === 'draft' && Boolean(event.is_draft);

  return {
    // Identity / provenance (bridge-owned)
    picpeak_event_id: event.id,
    picpeak_slug: event.slug,
    picpeak_share_url: shareUrl !== undefined ? shareUrl : shareUrlFor(event),
    picpeak_status: status,
    picpeak_synced_at: now,

    // NOT NULL identity — bridge service profile until S4 owner mapping
    owner_admin_id: BRIDGE_ADMIN_ID,
    created_by_admin_id: BRIDGE_ADMIN_ID,
    client_id: clientId || BRIDGE_CLIENT_ID,

    // Content
    name: event.event_name || `Event ${event.slug || event.id}`,
    gallery_title: event.event_name || null,
    client_name: event.customer_name || null,
    client_phone: event.customer_phone || null,
    access_code: accessCodeFor(event),
    shoot_type: event.event_type || null,

    // Commerce / lock semantics for mirrored rows
    price: 0,
    is_paid: !isDraft,
    is_locked: false,
    is_active: status === 'published',

    // Counts (photos live in PicPeak/S3 — Supabase never uploads here)
    total_photos: photoCount,
    expected_file_count: photoCount,
    estimated_total_size: Number(event.total_size_bytes) || 0,
    upload_status: 'completed',
    sms_sent: false,
    whatsapp_sent: false,

    // Dates
    expires_at: event.expires_at || null,
    created_at: event.created_at || now
  };
}

/**
 * Fields PATCHed on a content change. Excludes access_code (an insert-time
 * secret: re-deriving a random one each cycle would rotate it under the
 * client's feet) and created_at (immutable source value).
 */
const PATCH_FIELDS = [
  'picpeak_slug',
  'picpeak_share_url',
  'picpeak_status',
  'picpeak_synced_at',
  'owner_admin_id',
  'created_by_admin_id',
  'client_id',
  'name',
  'gallery_title',
  'client_name',
  'client_phone',
  'shoot_type',
  'price',
  'is_paid',
  'is_locked',
  'is_active',
  'total_photos',
  'expected_file_count',
  'estimated_total_size',
  'upload_status',
  'sms_sent',
  'whatsapp_sent',
  'expires_at'
];

/** Fields compared to decide whether a PATCH is needed at all. */
const COMPARE_FIELDS = PATCH_FIELDS.filter((f) => f !== 'picpeak_synced_at');

function patchPayloadFor(payload) {
  const out = {};
  for (const key of PATCH_FIELDS) out[key] = payload[key];
  return out;
}

// ── change detection ─────────────────────────────────────────────────

const DATE_KEYS = new Set(['expires_at']);

function equalValue(key, a, b) {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  if (DATE_KEYS.has(key)) {
    // timestamptz round-trips as +00:00 while the source carries .000Z —
    // compare instants, not strings, or every cycle would look like a diff.
    const ta = Date.parse(a);
    const tb = Date.parse(b);
    if (!Number.isNaN(ta) && !Number.isNaN(tb)) return ta === tb;
  }
  if (typeof a === 'boolean' || typeof b === 'boolean') {
    return Boolean(a) === Boolean(b);
  }
  if (typeof a === 'number' || typeof b === 'number') {
    return Number(a) === Number(b);
  }
  return String(a) === String(b);
}

/** Fetch the comparable subset of the existing mirror row (null = none). */
async function fetchMirrorRow(eventId) {
  const { data, error } = await restFetch(
    `${tablesUrl('galleries')}?picpeak_event_id=eq.${encodeURIComponent(
      eventId
    )}&select=${COMPARE_FIELDS.join(',')}`,
    { method: 'GET', headers: authHeaders() }
  );
  if (error) throw error;
  return Array.isArray(data) ? data[0] || null : data;
}

// ── upsert ───────────────────────────────────────────────────────────

/**
 * Upsert one gallery row: INSERT when never mirrored, otherwise PATCH
 * only when content actually changed (change-sync).
 * @returns {Promise<'inserted'|'updated'|'unchanged'>}
 */
async function upsertGallery(payload) {
  const existing = await fetchMirrorRow(payload.picpeak_event_id);

  if (!existing) {
    try {
      await restPost('galleries', payload);
      return 'inserted';
    } catch (err) {
      // Unique violation on picpeak_event_id = a concurrent writer won the
      // race; fall through to the PATCH path instead of failing the cycle.
      if (err.status !== 409) throw err;
    }
  } else {
    // true when ANY field DIFFERS. equalValue returns equality, so it must
    // be negated here — the un-negated form read "some field matches",
    // which is true for virtually every row and turned every no-op poll
    // into a PATCH (caught by the 'second cycle → unchanged' test).
    const changed = COMPARE_FIELDS.some(
      (key) => !equalValue(key, existing[key], payload[key])
    );
    if (!changed) return 'unchanged';
  }

  await restPatch(
    'galleries',
    `picpeak_event_id=eq.${encodeURIComponent(payload.picpeak_event_id)}`,
    patchPayloadFor(payload)
  );
  return 'updated';
}

// ── cycle ────────────────────────────────────────────────────────────

/**
 * Run one mirror cycle: newest `BATCH_SIZE` events → Supabase.
 * @returns {Promise<{inserted:number,updated:number,unchanged:number,errors:number,skipped?:boolean}>}
 */
async function run() {
  if (!isConfigured()) {
    return { inserted: 0, updated: 0, unchanged: 0, errors: 0, skipped: true };
  }

  const summary = { inserted: 0, updated: 0, unchanged: 0, errors: 0 };

  try {
    await ensureBridgeRows();
  } catch (err) {
    logger.warn(`[bridge] mirror: bridge identity rows unavailable: ${err.message}`);
    summary.errors += 1;
    return summary;
  }

  let events;
  try {
    events = await fetchRecentEvents(BATCH_SIZE);
  } catch (err) {
    logger.warn(`[bridge] mirror: failed to read events: ${err.message}`);
    summary.errors += 1;
    return summary;
  }

  const clientCache = new Map();
  for (const event of events) {
    try {
      const clientId = await ensureClientFor(event, clientCache);
      const shareUrl = await resolveShareUrl(event);
      const payload = mapEventToGallery(event, { clientId, shareUrl });
      const result = await upsertGallery(payload);
      summary[result] = (summary[result] || 0) + 1;
    } catch (err) {
      summary.errors += 1;
      logger.warn(
        `[bridge] mirror: event ${event.id} (${event.slug}) failed: ${err.message}`
      );
    }
  }

  const { inserted, updated, unchanged, errors } = summary;
  if (inserted || updated || errors) {
    logger.info(
      `[bridge] mirror: ${inserted} inserted, ${updated} updated, ` +
        `${unchanged} unchanged, ${errors} errors`
    );
  }
  return summary;
}

module.exports = {
  isConfigured,
  run,
  // exported for tests
  BRIDGE_ADMIN_ID,
  BRIDGE_CLIENT_ID,
  mapEventToGallery,
  patchPayloadFor,
  deriveStatus,
  resolveShareUrl,
  shareUrlFor,
  accessCodeFor
};

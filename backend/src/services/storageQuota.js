/**
 * Per-photographer storage quota (server-enforced).
 *
 * PostgreSQL is authoritative: migration 412 creates the tables, the
 * `photos_storage_usage_sync` trigger on `photos` (managed originals only),
 * and the PL/pgSQL functions `allocate_tier`, `reserve_storage`,
 * `reserve_storage_for_event`, `commit_storage_reservation` and
 * `release_storage_reservation`. This module wraps those functions and
 * provides an equivalent transactional fallback for SQLite (dev/tests).
 *
 * A pool capacity of 0 means quota enforcement is not configured yet: uploads
 * are admitted and no holds are taken. Setting a capacity switches it on.
 */
const crypto = require('crypto');
const { db } = require('../database/db');
const logger = require('../utils/logger');

const MiB = 1024 * 1024;
const GiB = 1024 * MiB;
const MAX_BYTES = 1024 * GiB * 100; // 100 TiB sanity ceiling
const ORDER_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const WARN_RATIO = 0.8;
const CRITICAL_RATIO = 0.95;

class StorageQuotaError extends Error {
  constructor(code, message, status = 400, details = {}) {
    super(message);
    this.name = 'StorageQuotaError';
    this.code = code;
    this.status = status;
    this.statusCode = status;
    this.details = details;
  }
}

const MESSAGES = {
  storage_quota_exceeded: ['STORAGE_QUOTA_EXCEEDED', 'Storage quota full. Upgrade your storage plan to upload more files.', 413],
  storage_pool_full: ['STORAGE_POOL_FULL', 'Storage upgrades are unavailable: the storage pool is full.', 409],
  storage_downgrade_below_usage: ['STORAGE_DOWNGRADE_BELOW_USAGE', 'This plan is smaller than the storage already in use.', 409],
  storage_tier_not_found: ['STORAGE_TIER_NOT_FOUND', 'Storage plan not found or inactive.', 404],
  photographer_not_found: ['STORAGE_PHOTOGRAPHER_NOT_FOUND', 'Photographer account not found.', 404],
  storage_invalid_arguments: ['STORAGE_INVALID', 'Invalid storage request.', 400],
  storage_invalid_bytes: ['STORAGE_INVALID', 'Invalid storage size.', 400],
  storage_reservation_not_found: ['STORAGE_RESERVATION_NOT_FOUND', 'Storage reservation not found.', 410],
  storage_pool_missing: ['STORAGE_NOT_READY', 'Storage quota is not initialized.', 503],
};

function isPg(conn) {
  const client = conn?.client?.config?.client || db.client.config.client;
  return client === 'pg';
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= GiB) return `${(n / GiB).toFixed(n % GiB === 0 ? 0 : 2)} GB`;
  if (n >= MiB) return `${(n / MiB).toFixed(n % MiB === 0 ? 0 : 1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${n} B`;
}

function parseDetail(detail) {
  const out = {};
  if (typeof detail !== 'string') return out;
  for (const part of detail.split(/[,\s]+/)) {
    const [key, value] = part.split('=');
    if (key && value !== undefined && /^\d+$/.test(value)) out[key] = Number(value);
  }
  return out;
}

function translatePgError(err) {
  if (err instanceof StorageQuotaError) return err;
  const message = String(err?.message || '');
  const key = Object.keys(MESSAGES).find((name) => message.includes(name));
  if (!key) return null;
  const [code, text, status] = MESSAGES[key];
  const details = parseDetail(err.detail);
  let finalMessage = text;
  if (key === 'storage_quota_exceeded') {
    finalMessage = `Storage quota full (${formatBytes(details.used_bytes || 0)} used of ${formatBytes(details.quota_bytes || 0)}). Upgrade your storage plan to upload more files.`;
    // 413 with the client-visible code is what upload routes surface.
    return new StorageQuotaError(code, finalMessage, status, details);
  }
  return new StorageQuotaError(code, finalMessage, status, details);
}

function asNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeTier(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    name: row.name,
    quota_bytes: asNumber(row.quota_bytes),
    price_cents: asNumber(row.price_cents),
    currency: row.currency || 'KES',
    is_active: row.is_active === undefined ? true : Boolean(Number(row.is_active)),
    sort_order: asNumber(row.sort_order),
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  };
}

function normalizeReservationRow(row) {
  if (!row || row.id == null) return null;
  return {
    id: row.id,
    photographer_id: Number(row.photographer_id),
    bytes: asNumber(row.bytes),
    state: row.state || 'reserved',
    expires_at: row.expires_at || null,
  };
}

function normalizeStorageRow(row) {
  if (!row) return null;
  return {
    photographer_id: Number(row.photographer_id),
    tier_id: row.tier_id == null ? null : Number(row.tier_id),
    quota_bytes: asNumber(row.quota_bytes),
    used_bytes: asNumber(row.used_bytes),
    reserved_bytes: asNumber(row.reserved_bytes),
    updated_at: row.updated_at || null,
  };
}

let readyCache = { value: false, at: 0 };
async function tablesReady(conn = db) {
  const now = Date.now();
  if (readyCache.value && now - readyCache.at < 30000) return true;
  if (!readyCache.value && now - readyCache.at < 2000) return false;
  try {
    const has = await conn.schema.hasTable('photographer_storage');
    readyCache = { value: !!has, at: now };
    return !!has;
  } catch (err) {
    readyCache = { value: false, at: now };
    return false;
  }
}

function resetReadyCache() {
  readyCache = { value: false, at: 0 };
}

async function getPool(conn = db) {
  const row = await conn('storage_pool').where({ id: 1 }).first();
  return {
    capacity_bytes: asNumber(row?.capacity_bytes),
    updated_at: row?.updated_at || null,
    updated_by: row?.updated_by == null ? null : Number(row.updated_by),
  };
}

async function isEnabled(conn = db) {
  if (!(await tablesReady(conn))) return false;
  try {
    const pool = await getPool(conn);
    return pool.capacity_bytes > 0;
  } catch (err) {
    return false;
  }
}

// ── Owner + usage helpers ───────────────────────────────────────────────────

async function ownerlessSuperAdminId(conn) {
  const row = await conn('admin_users as a')
    .join('roles as r', 'r.id', 'a.role_id')
    .where('r.name', 'super_admin')
    .orderBy('a.is_active', 'desc')
    .orderBy('a.id', 'asc')
    .first('a.id');
  return row ? Number(row.id) : null;
}

async function resolveOwner(conn, eventId) {
  if (eventId == null) return null;
  if (isPg(conn)) {
    const res = await conn.raw('SELECT storage_owner_for_event(?) AS owner', [Number(eventId)]);
    const owner = res.rows?.[0]?.owner;
    return owner == null ? null : Number(owner);
  }
  const event = await conn('events').where({ id: eventId }).first('created_by');
  if (!event) return null;
  return event.created_by != null ? Number(event.created_by) : ownerlessSuperAdminId(conn);
}

async function computeUsed(conn, photographerId) {
  const id = Number(photographerId);
  if (!Number.isInteger(id)) return 0;
  if (isPg(conn)) {
    const res = await conn.raw(
      `SELECT COALESCE(SUM(p.size_bytes), 0)::bigint AS used
         FROM photos p
        WHERE p.source_origin = 'managed'
          AND COALESCE(p.size_bytes, 0) > 0
          AND storage_owner_for_event(p.event_id) = ?`, [id]);
    return asNumber(res.rows?.[0]?.used);
  }
  const owned = await conn('events').where({ created_by: id }).pluck('id');
  const fallback = await ownerlessSuperAdminId(conn);
  if (fallback === id) {
    const ownerless = await conn('events').whereNull('created_by').pluck('id');
    owned.push(...ownerless);
  }
  if (!owned.length) return 0;
  const sum = await conn('photos')
    .where({ source_origin: 'managed' })
    .where('size_bytes', '>', 0)
    .whereIn('event_id', owned)
    .sum('size_bytes as used')
    .first();
  return asNumber(sum?.used);
}

async function ensurePhotographerRow(conn, photographerId) {
  const id = Number(photographerId);
  const existing = await conn('photographer_storage').where({ photographer_id: id }).first();
  if (existing) return normalizeStorageRow(existing);
  const used = await computeUsed(conn, id);
  await conn('photographer_storage')
    .insert({ photographer_id: id, tier_id: null, quota_bytes: used, used_bytes: used, reserved_bytes: 0, updated_at: new Date().toISOString() })
    .onConflict('photographer_id')
    .ignore();
  const row = await conn('photographer_storage').where({ photographer_id: id }).first();
  return normalizeStorageRow(row);
}

// ── Upload reservations ─────────────────────────────────────────────────────

async function reserveForPhotographer(conn, photographerId, bytes) {
  const id = Number(photographerId);
  const size = Math.ceil(Number(bytes));
  if (!Number.isInteger(id) || id <= 0) throw new StorageQuotaError('STORAGE_INVALID', 'Invalid photographer for storage reservation', 400);
  if (!Number.isFinite(size) || size <= 0) throw new StorageQuotaError('STORAGE_INVALID', 'Invalid file size for storage reservation', 400);
  if (size > MAX_BYTES) throw new StorageQuotaError('STORAGE_INVALID', 'File size exceeds the storage limit', 400);

  await ensurePhotographerRow(conn, id);
  if (isPg(conn)) {
    try {
      const res = await conn.raw(
        `WITH r AS MATERIALIZED (SELECT reserve_storage(?, ?) AS v)
         SELECT (v).id AS id, (v).photographer_id AS photographer_id, (v).bytes AS bytes, (v).state AS state
           FROM r`, [id, size]);
      return normalizeReservationRow(res.rows?.[0]);
    } catch (err) {
      const mapped = translatePgError(err);
      if (mapped) throw mapped;
      throw err;
    }
  }
  // SQLite/Knex fallback: one write transaction, same arithmetic as the SQL
  // function. The read-check-update must not interleave with another hold.
  return conn.transaction(async (trx) => {
    await releaseExpiredReservations(trx, id);
    const row = await trx('photographer_storage').where({ photographer_id: id }).first();
    if (!row || asNumber(row.quota_bytes) <= 0
        || asNumber(row.used_bytes) + asNumber(row.reserved_bytes) + size > asNumber(row.quota_bytes)) {
      throw new StorageQuotaError('STORAGE_QUOTA_EXCEEDED', MESSAGES.storage_quota_exceeded[1], 413, {
        used_bytes: asNumber(row?.used_bytes), reserved_bytes: asNumber(row?.reserved_bytes),
        quota_bytes: asNumber(row?.quota_bytes), requested_bytes: size,
      });
    }
    const reservation = { id: crypto.randomUUID(), photographer_id: id, bytes: size, state: 'reserved', expires_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString() };
    await trx('storage_reservations').insert({ ...reservation, created_at: new Date().toISOString() });
    await trx('photographer_storage').where({ photographer_id: id }).update({
      reserved_bytes: asNumber(row.reserved_bytes) + size,
      updated_at: new Date().toISOString(),
    });
    return reservation;
  });
}

/**
 * Atomically hold `bytes` against the owner of `eventId` (or `adminId` when no
 * event is involved). Returns the reservation or null when quota enforcement
 * is not configured. Throws STORAGE_QUOTA_EXCEEDED (413) when it does not fit.
 */
async function reserveForUpload(conn, { adminId = null, eventId = null, bytes }) {
  if (!(await isEnabled(conn))) return null;
  const size = Math.ceil(Number(bytes));
  if (!Number.isFinite(size) || size <= 0) throw new StorageQuotaError('STORAGE_INVALID', 'Invalid file size for storage reservation', 400);
  const owner = eventId != null ? await resolveOwner(conn, eventId) : (adminId != null ? Number(adminId) : null);
  if (!owner) throw new StorageQuotaError('STORAGE_OWNER_MISSING', 'No photographer owns this gallery for storage accounting.', 409);
  return reserveForPhotographer(conn, owner, size);
}

async function commitReservation(conn, reservationId) {
  if (!reservationId) return false;
  if (isPg(conn)) {
    try {
      const res = await conn.raw('SELECT commit_storage_reservation(?::uuid) AS ok', [reservationId]);
      return Boolean(res.rows?.[0]?.ok);
    } catch (err) {
      const mapped = translatePgError(err);
      if (mapped && mapped.code === 'STORAGE_RESERVATION_NOT_FOUND') return false;
      throw mapped || err;
    }
  }
  return conn.transaction(async (trx) => {
    const res = await trx('storage_reservations').where({ id: reservationId, state: 'reserved' }).first();
    if (!res) return false;
    await trx('storage_reservations').where({ id: reservationId }).update({ state: 'committed', settled_at: new Date().toISOString() });
    const row = await trx('photographer_storage').where({ photographer_id: res.photographer_id }).first();
    if (row) {
      await trx('photographer_storage').where({ photographer_id: res.photographer_id }).update({
        reserved_bytes: Math.max(0, asNumber(row.reserved_bytes) - asNumber(res.bytes)),
        used_bytes: asNumber(row.used_bytes) + asNumber(res.bytes),
        updated_at: new Date().toISOString(),
      });
    }
    return true;
  });
}

async function releaseReservation(conn, reservationId) {
  if (!reservationId) return false;
  if (isPg(conn)) {
    try {
      const res = await conn.raw('SELECT release_storage_reservation(?::uuid) AS ok', [reservationId]);
      return Boolean(res.rows?.[0]?.ok);
    } catch (err) {
      const mapped = translatePgError(err);
      if (mapped && mapped.code === 'STORAGE_RESERVATION_NOT_FOUND') return false;
      throw mapped || err;
    }
  }
  return conn.transaction(async (trx) => {
    const res = await trx('storage_reservations').where({ id: reservationId, state: 'reserved' }).first();
    if (!res) return false;
    await trx('storage_reservations').where({ id: reservationId }).update({ state: 'released', settled_at: new Date().toISOString() });
    const row = await trx('photographer_storage').where({ photographer_id: res.photographer_id }).first();
    if (row) {
      await trx('photographer_storage').where({ photographer_id: res.photographer_id }).update({
        reserved_bytes: Math.max(0, asNumber(row.reserved_bytes) - asNumber(res.bytes)),
        updated_at: new Date().toISOString(),
      });
    }
    return true;
  });
}

async function releaseExpiredReservations(conn = db, photographerId = null) {
  if (!(await tablesReady(conn))) return 0;
  if (isPg(conn)) {
    const res = await conn.raw('SELECT release_expired_storage_reservations(?) AS count', [photographerId]);
    return asNumber(res.rows?.[0]?.count);
  }
  let query = conn('storage_reservations').where({ state: 'reserved' }).where('expires_at', '<', new Date().toISOString());
  if (photographerId != null) query = query.where({ photographer_id: photographerId });
  const stale = await query.select('id', 'photographer_id', 'bytes');
  for (const res of stale) {
    await conn('storage_reservations').where({ id: res.id, state: 'reserved' }).update({ state: 'expired', settled_at: new Date().toISOString() });
    const row = await conn('photographer_storage').where({ photographer_id: res.photographer_id }).first();
    if (row) {
      await conn('photographer_storage').where({ photographer_id: res.photographer_id }).update({
        reserved_bytes: Math.max(0, asNumber(row.reserved_bytes) - asNumber(res.bytes)),
        updated_at: new Date().toISOString(),
      });
    }
  }
  return stale.length;
}

// ── Pool + tiers ────────────────────────────────────────────────────────────

async function listTiers({ activeOnly = false, conn = db } = {}) {
  let query = conn('storage_tiers');
  if (activeOnly) query = query.where({ is_active: true });
  const rows = await query.orderBy('sort_order', 'asc').orderBy('id', 'asc');
  return rows.map(normalizeTier);
}

async function getTier(tierId, conn = db) {
  const row = await conn('storage_tiers').where({ id: Number(tierId) }).first();
  return normalizeTier(row);
}

function parseTierInput(input, { partial = false } = {}) {
  const body = input || {};
  const out = {};
  if (body.name !== undefined || !partial) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 100) throw new StorageQuotaError('STORAGE_INVALID', 'Plan name is required (max 100 characters)', 400);
    out.name = name;
  }
  if (body.quota_bytes !== undefined || !partial) {
    const quota = Number(body.quota_bytes);
    if (!Number.isSafeInteger(quota) || quota <= 0 || quota > MAX_BYTES) {
      throw new StorageQuotaError('STORAGE_INVALID', 'quota_bytes must be a positive whole number of bytes', 400);
    }
    out.quota_bytes = quota;
  }
  if (body.price_cents !== undefined || !partial) {
    const price = body.price_cents === undefined ? 0 : Number(body.price_cents);
    if (!Number.isSafeInteger(price) || price < 0) throw new StorageQuotaError('STORAGE_INVALID', 'price_cents must be zero or more', 400);
    out.price_cents = price;
  }
  if (body.currency !== undefined || !partial) {
    const currency = String(body.currency || 'KES').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) throw new StorageQuotaError('STORAGE_INVALID', 'currency must be a 3-letter code', 400);
    out.currency = currency;
  }
  if (body.is_active !== undefined || !partial) out.is_active = body.is_active !== false && body.is_active !== 0 && body.is_active !== 'false';
  if (body.sort_order !== undefined) {
    const order = Number(body.sort_order);
    if (!Number.isSafeInteger(order)) throw new StorageQuotaError('STORAGE_INVALID', 'sort_order must be a whole number', 400);
    out.sort_order = order;
  }
  out.updated_at = new Date().toISOString();
  return out;
}

async function createTier(input) {
  const values = parseTierInput(input);
  if (values.sort_order === undefined) {
    const max = await db('storage_tiers').max('sort_order as max').first();
    values.sort_order = asNumber(max?.max) + 1;
  }
  const inserted = await db('storage_tiers').insert({ ...values, created_at: new Date().toISOString() }).returning('id');
  const id = inserted?.[0]?.id ?? inserted?.[0] ?? inserted;
  return getTier(id);
}

async function updateTier(tierId, input) {
  const id = Number(tierId);
  if (!Number.isInteger(id)) throw new StorageQuotaError('STORAGE_INVALID', 'Invalid plan id', 400);
  const existing = await db('storage_tiers').where({ id }).first();
  if (!existing) throw new StorageQuotaError('STORAGE_TIER_NOT_FOUND', 'Storage plan not found.', 404);
  const values = parseTierInput(input, { partial: true });
  if (Object.keys(values).length > 1) await db('storage_tiers').where({ id }).update(values);
  return getTier(id);
}

async function retireTier(tierId) {
  const id = Number(tierId);
  const existing = await db('storage_tiers').where({ id }).first();
  if (!existing) throw new StorageQuotaError('STORAGE_TIER_NOT_FOUND', 'Storage plan not found.', 404);
  const [usedBy, ordered] = await Promise.all([
    db('photographer_storage').where({ tier_id: id }).first('photographer_id'),
    db('storage_upgrade_orders').where({ to_tier_id: id }).first('id'),
  ]);
  if (usedBy || ordered) {
    await db('storage_tiers').where({ id }).update({ is_active: false, updated_at: new Date().toISOString() });
    return { deleted: false, retired: true };
  }
  await db('storage_tiers').where({ id }).del();
  return { deleted: true, retired: false };
}

async function setPoolCapacity(capacityBytes, updatedBy = null) {
  const capacity = Number(capacityBytes);
  if (!Number.isSafeInteger(capacity) || capacity < 0 || capacity > MAX_BYTES) {
    throw new StorageQuotaError('STORAGE_INVALID', 'capacity_bytes must be zero or a positive whole number of bytes', 400);
  }
  return db.transaction(async (trx) => {
    await trx('storage_pool').insert({ id: 1, capacity_bytes: 0 }).onConflict('id').ignore();
    const pool = await trx('storage_pool').where({ id: 1 }).modify((q) => (isPg(trx) ? q.forUpdate() : q)).first();
    const allocatedRow = await trx('photographer_storage').sum('quota_bytes as allocated').first();
    const allocated = asNumber(allocatedRow?.allocated);
    if (capacity > 0 && capacity < allocated) {
      throw new StorageQuotaError('STORAGE_POOL_BELOW_ALLOCATED',
        `Pool capacity cannot be lower than already allocated storage (${formatBytes(allocated)}).`, 409, { allocated_bytes: allocated });
    }
    await trx('storage_pool').where({ id: 1 }).update({
      capacity_bytes: capacity,
      updated_at: new Date().toISOString(),
      updated_by: updatedBy || null,
    });
    return { ...pool, capacity_bytes: capacity };
  });
}

// ── Tier allocation ─────────────────────────────────────────────────────────

async function allocateTierInTrx(trx, photographerId, tierId) {
  const userId = Number(photographerId);
  const tierPk = Number(tierId);
  if (!Number.isInteger(userId) || !Number.isInteger(tierPk)) {
    throw new StorageQuotaError('STORAGE_INVALID', 'Invalid photographer or plan', 400);
  }
  if (isPg(trx)) {
    try {
      await trx.raw('SELECT allocate_tier(?, ?)', [userId, tierPk]);
    } catch (err) {
      const mapped = translatePgError(err);
      if (mapped) throw mapped;
      throw err;
    }
    const row = await trx('photographer_storage').where({ photographer_id: userId }).first();
    return normalizeStorageRow(row);
  }

  const user = await trx('admin_users').where({ id: userId }).first('id');
  if (!user) throw new StorageQuotaError('STORAGE_PHOTOGRAPHER_NOT_FOUND', MESSAGES.photographer_not_found[1], 404);
  const pool = await trx('storage_pool').where({ id: 1 }).first();
  if (!pool) throw new StorageQuotaError('STORAGE_NOT_READY', MESSAGES.storage_pool_missing[1], 503);
  const tier = await trx('storage_tiers').where({ id: tierPk }).where({ is_active: true }).first();
  if (!tier) throw new StorageQuotaError('STORAGE_TIER_NOT_FOUND', MESSAGES.storage_tier_not_found[1], 404);
  const row = await ensurePhotographerRow(trx, userId);
  if (row.tier_id === tierPk && row.quota_bytes === asNumber(tier.quota_bytes)) return row;
  if (asNumber(tier.quota_bytes) < row.used_bytes) {
    throw new StorageQuotaError('STORAGE_DOWNGRADE_BELOW_USAGE',
      `This plan (${formatBytes(tier.quota_bytes)}) is smaller than the storage already in use (${formatBytes(row.used_bytes)}).`, 409,
      { used_bytes: row.used_bytes, requested_quota_bytes: asNumber(tier.quota_bytes) });
  }
  const others = await trx('photographer_storage').whereNot({ photographer_id: userId }).sum('quota_bytes as allocated').first();
  const allocatedOthers = asNumber(others?.allocated);
  if (allocatedOthers + asNumber(tier.quota_bytes) > asNumber(pool.capacity_bytes)) {
    throw new StorageQuotaError('STORAGE_POOL_FULL', MESSAGES.storage_pool_full[1], 409,
      { capacity_bytes: asNumber(pool.capacity_bytes), allocated_others_bytes: allocatedOthers, requested_quota_bytes: asNumber(tier.quota_bytes) });
  }
  await trx('photographer_storage').where({ photographer_id: userId }).update({
    tier_id: tierPk,
    quota_bytes: asNumber(tier.quota_bytes),
    updated_at: new Date().toISOString(),
  });
  return normalizeStorageRow(await trx('photographer_storage').where({ photographer_id: userId }).first());
}

async function allocateTier(photographerId, tierId) {
  return db.transaction((trx) => allocateTierInTrx(trx, photographerId, tierId));
}

// ── Status, options, overview ───────────────────────────────────────────────

function warningLevel(usedBytes, quotaBytes) {
  if (!quotaBytes || quotaBytes <= 0) return 'none';
  const ratio = usedBytes / quotaBytes;
  if (ratio >= CRITICAL_RATIO) return 'critical';
  if (ratio >= WARN_RATIO) return 'warning';
  return 'none';
}

async function poolSnapshot(conn = db) {
  const pool = await getPool(conn);
  const allocatedRow = await conn('photographer_storage').sum('quota_bytes as allocated').sum('used_bytes as used').sum('reserved_bytes as reserved').first();
  const allocated = asNumber(allocatedRow?.allocated);
  const now = new Date().toISOString();
  const heldRow = await conn('storage_upgrade_orders')
    .whereIn('status', ['pending', 'paid'])
    .andWhere((q) => q.whereNull('expires_at').orWhere('expires_at', '>', now))
    .sum('quota_delta_bytes as held')
    .first();
  const held = asNumber(heldRow?.held);
  const capacity = pool.capacity_bytes;
  return {
    capacity_bytes: capacity,
    allocated_bytes: allocated,
    used_bytes: asNumber(allocatedRow?.used),
    reserved_bytes: asNumber(allocatedRow?.reserved),
    held_bytes: held,
    free_bytes: Math.max(0, capacity - allocated),
    available_bytes: Math.max(0, capacity - allocated - held),
    enforcement: capacity > 0,
  };
}

async function cancelExpiredPendingOrders(conn = db) {
  const now = new Date().toISOString();
  const updated = await conn('storage_upgrade_orders')
    .where({ status: 'pending' })
    .whereNotNull('expires_at')
    .where('expires_at', '<', now)
    .update({ status: 'cancelled', last_error: 'expired', updated_at: now });
  return Number(updated) || 0;
}

async function getPhotographerStatus(photographerId) {
  const id = Number(photographerId);
  if (!(await tablesReady())) {
    return {
      ready: false, enforcement: false, photographer_id: id, tier: null, tier_id: null,
      quota_bytes: 0, used_bytes: 0, reserved_bytes: 0, available_bytes: 0, usage_percent: 0,
      warning: 'none', pool: null, upgrade_options: [], upgrades_available: false,
      upgrades_unavailable_reason: 'not_configured',
    };
  }
  await releaseExpiredReservations(db, id).catch(() => {});
  await cancelExpiredPendingOrders(db).catch(() => {});
  const row = await ensurePhotographerRow(db, id);
  const tier = row.tier_id ? await getTier(row.tier_id) : null;
  const pool = await poolSnapshot(db);
  const tiers = await listTiers({ activeOnly: true });
  const used = row.used_bytes;
  const quota = row.quota_bytes;
  const allocatedOthers = Math.max(0, pool.allocated_bytes - quota);
  const options = tiers
    .filter((t) => t.quota_bytes > quota)
    .map((t) => ({
      ...t,
      delta_bytes: t.quota_bytes - quota,
      fits_pool: pool.capacity_bytes > 0 && allocatedOthers + pool.held_bytes + t.quota_bytes <= pool.capacity_bytes,
    }))
    .map((t) => ({ ...t, available: t.fits_pool }));
  const anyAvailable = options.some((o) => o.available);
  let reason = null;
  if (!pool.enforcement) reason = 'not_configured';
  else if (!options.length) reason = 'no_upgrade_plan';
  else if (!anyAvailable) reason = 'pool_full';

  const percent = quota > 0 ? Math.round((used / quota) * 1000) / 10 : 0;
  return {
    ready: true,
    enforcement: pool.enforcement,
    photographer_id: id,
    tier,
    tier_id: row.tier_id,
    quota_bytes: quota,
    used_bytes: used,
    reserved_bytes: row.reserved_bytes,
    available_bytes: Math.max(0, quota - used - row.reserved_bytes),
    usage_percent: percent,
    warning: warningLevel(used, quota),
    pool: {
      capacity_bytes: pool.capacity_bytes,
      allocated_bytes: pool.allocated_bytes,
      free_bytes: pool.free_bytes,
      available_bytes: pool.available_bytes,
      held_bytes: pool.held_bytes,
    },
    upgrade_options: options,
    upgrades_available: anyAvailable,
    upgrades_unavailable_reason: anyAvailable ? null : reason,
  };
}

function formatOrder(row, extra = {}) {
  if (!row) return null;
  return {
    id: row.id,
    photographer_id: Number(row.photographer_id),
    from_tier_id: row.from_tier_id == null ? null : Number(row.from_tier_id),
    to_tier_id: Number(row.to_tier_id),
    from_quota_bytes: asNumber(row.from_quota_bytes),
    quota_delta_bytes: asNumber(row.quota_delta_bytes),
    amount_cents: asNumber(row.amount_cents),
    currency: row.currency || 'KES',
    status: row.status,
    provider: row.provider || null,
    provider_ref: row.provider_ref || null,
    last_error: row.last_error || null,
    expires_at: row.expires_at || null,
    created_at: row.created_at || null,
    paid_at: row.paid_at || null,
    applied_at: row.applied_at || null,
    updated_at: row.updated_at || null,
    ...extra,
  };
}

async function raiseAlert(conn, { kind, message, photographerId = null, orderId = null }) {
  try {
    let query = conn('storage_alerts').where({ kind }).whereNull('acknowledged_at');
    if (photographerId == null) query = query.whereNull('photographer_id'); else query = query.where({ photographer_id: photographerId });
    if (orderId == null) query = query.whereNull('order_id'); else query = query.where({ order_id: orderId });
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const existing = await query.where('created_at', '>', since).first('id');
    if (existing) return existing.id;
    const inserted = await conn('storage_alerts').insert({
      kind, message, photographer_id: photographerId, order_id: orderId, created_at: new Date().toISOString(),
    }).returning('id');
    return inserted?.[0]?.id ?? inserted?.[0] ?? null;
  } catch (err) {
    logger.warn('Could not record storage alert', { kind, error: err.message });
    return null;
  }
}

async function createUpgradeOrder(photographerId, tierId) {
  const userId = Number(photographerId);
  const tierPk = Number(tierId);
  if (!Number.isInteger(userId) || !Number.isInteger(tierPk)) {
    throw new StorageQuotaError('STORAGE_INVALID', 'Invalid photographer or plan', 400);
  }
  if (!(await tablesReady())) throw new StorageQuotaError('STORAGE_NOT_READY', 'Storage quota is not initialized.', 503);

  return db.transaction(async (trx) => {
    await trx('storage_pool').insert({ id: 1, capacity_bytes: 0 }).onConflict('id').ignore();
    const poolRow = await trx('storage_pool').where({ id: 1 }).modify((q) => (isPg(trx) ? q.forUpdate() : q)).first();
    const capacity = asNumber(poolRow?.capacity_bytes);
    if (capacity <= 0) throw new StorageQuotaError('STORAGE_UPGRADES_UNAVAILABLE', 'Storage upgrades are not available yet.', 409, { reason: 'not_configured' });

    const row = await ensurePhotographerRow(trx, userId);
    const tier = await trx('storage_tiers').where({ id: tierPk }).where({ is_active: true }).first();
    if (!tier) throw new StorageQuotaError('STORAGE_TIER_NOT_FOUND', MESSAGES.storage_tier_not_found[1], 404);
    if (asNumber(tier.quota_bytes) <= row.quota_bytes) {
      throw new StorageQuotaError('STORAGE_NOT_AN_UPGRADE', 'Choose a plan with more storage than your current plan.', 400);
    }

    // Supersede this photographer's earlier unpaid orders so they do not hold pool space.
    await trx('storage_upgrade_orders')
      .where({ photographer_id: userId, status: 'pending' })
      .update({ status: 'cancelled', last_error: 'superseded', updated_at: new Date().toISOString() });

    const allocatedOthersRow = await trx('photographer_storage').whereNot({ photographer_id: userId }).sum('quota_bytes as allocated').first();
    const allocatedOthers = asNumber(allocatedOthersRow?.allocated);
    const now = new Date().toISOString();
    const heldOthersRow = await trx('storage_upgrade_orders')
      .whereIn('status', ['pending', 'paid'])
      .whereNot({ photographer_id: userId })
      .andWhere((q) => q.whereNull('expires_at').orWhere('expires_at', '>', now))
      .sum('quota_delta_bytes as held')
      .first();
    const heldOthers = asNumber(heldOthersRow?.held);

    if (allocatedOthers + heldOthers + asNumber(tier.quota_bytes) > capacity) {
      await raiseAlert(trx, {
        kind: 'upgrade_pool_full',
        message: `Upgrade unavailable: pool has no room for "${tier.name}" (${formatBytes(tier.quota_bytes)}). Free ${formatBytes(allocatedOthers + heldOthers + asNumber(tier.quota_bytes) - capacity)} or raise pool capacity.`,
        photographerId: userId,
      });
      throw new StorageQuotaError('STORAGE_UPGRADES_UNAVAILABLE', 'Upgrades unavailable: the storage pool is full.', 409, {
        reason: 'pool_full', capacity_bytes: capacity, allocated_others_bytes: allocatedOthers, held_bytes: heldOthers,
        requested_quota_bytes: asNumber(tier.quota_bytes),
      });
    }

    const order = {
      id: crypto.randomUUID(),
      photographer_id: userId,
      from_tier_id: row.tier_id,
      to_tier_id: tierPk,
      from_quota_bytes: row.quota_bytes,
      quota_delta_bytes: asNumber(tier.quota_bytes) - row.quota_bytes,
      amount_cents: asNumber(tier.price_cents),
      currency: tier.currency || 'KES',
      status: 'pending',
      expires_at: new Date(Date.now() + ORDER_TTL_MS).toISOString(),
      created_at: now,
      updated_at: now,
    };
    await trx('storage_upgrade_orders').insert(order);
    return formatOrder(order, { tier: normalizeTier(tier) });
  });
}

async function applyOrderPaid(orderId, provider, providerRef) {
  return db.transaction(async (trx) => {
    const order = await trx('storage_upgrade_orders').where({ id: orderId })
      .modify((q) => (isPg(trx) ? q.forUpdate() : q)).first();
    if (!order) throw new StorageQuotaError('STORAGE_ORDER_NOT_FOUND', 'Storage order not found.', 404);
    if (order.status === 'applied') return { applied: true, order: formatOrder(order), duplicate: true };
    if (order.status === 'cancelled' || order.status === 'failed') {
      await raiseAlert(trx, {
        kind: 'payment_after_close',
        message: `Payment (${provider} ${String(providerRef || '').slice(0, 64)} ${order.currency} ${(asNumber(order.amount_cents) / 100).toFixed(2)}) arrived for closed order ${order.id}. Review and refund or re-issue manually.`,
        photographerId: order.photographer_id, orderId: order.id,
      });
      return { applied: false, order: formatOrder(order), error: 'ORDER_CLOSED' };
    }
    const now = new Date().toISOString();
    if (order.status === 'pending') {
      await trx('storage_upgrade_orders').where({ id: order.id }).update({
        status: 'paid', paid_at: now, provider: provider || order.provider || 'manual',
        provider_ref: providerRef || order.provider_ref || null, updated_at: now, last_error: null,
      });
    } else if (order.status === 'paid' && providerRef && !order.provider_ref) {
      await trx('storage_upgrade_orders').where({ id: order.id }).update({ provider_ref: providerRef, updated_at: now });
    }

    try {
      await trx.transaction((sp) => allocateTierInTrx(sp, order.photographer_id, order.to_tier_id));
      const appliedAt = new Date().toISOString();
      await trx('storage_upgrade_orders').where({ id: order.id }).update({
        status: 'applied', applied_at: appliedAt, updated_at: appliedAt, last_error: null,
      });
      const finalRow = await trx('storage_upgrade_orders').where({ id: order.id }).first();
      return { applied: true, order: formatOrder(finalRow) };
    } catch (err) {
      const mapped = err instanceof StorageQuotaError ? err : new StorageQuotaError('STORAGE_ALLOCATION_FAILED', err.message || 'Storage plan could not be applied.', 500);
      await trx('storage_upgrade_orders').where({ id: order.id }).update({
        status: 'paid', provider_ref: providerRef || order.provider_ref || null, last_error: `${mapped.code}: ${mapped.message}`, updated_at: new Date().toISOString(),
      });
      await raiseAlert(trx, {
        kind: 'paid_order_not_applied',
        message: `Paid storage order ${order.id} could not be applied (${mapped.message}). User ${order.photographer_id} paid ${(asNumber(order.amount_cents) / 100).toFixed(2)} ${order.currency}; resolve or refund.`,
        photographerId: order.photographer_id, orderId: order.id,
      });
      const updated = await trx('storage_upgrade_orders').where({ id: order.id }).first();
      return { applied: false, order: formatOrder(updated), error: mapped.code };
    }
  });
}

async function cancelOrder(orderId, { ownerId = null, adminId = null } = {}) {
  return db.transaction(async (trx) => {
    const order = await trx('storage_upgrade_orders').where({ id: orderId })
      .modify((q) => (isPg(trx) ? q.forUpdate() : q)).first();
    if (!order) throw new StorageQuotaError('STORAGE_ORDER_NOT_FOUND', 'Storage order not found.', 404);
    if (ownerId != null && Number(order.photographer_id) !== Number(ownerId)) {
      throw new StorageQuotaError('STORAGE_ORDER_NOT_FOUND', 'Storage order not found.', 404);
    }
    if (order.status === 'applied' || order.status === 'paid') {
      throw new StorageQuotaError('STORAGE_ORDER_CANNOT_CANCEL', 'A paid order cannot be cancelled here.', 409);
    }
    if (order.status === 'pending') {
      await trx('storage_upgrade_orders').where({ id: order.id }).update({
        status: 'cancelled', last_error: adminId ? `cancelled_by_admin_${adminId}` : 'cancelled_by_photographer', updated_at: new Date().toISOString(),
      });
    }
    return formatOrder(await trx('storage_upgrade_orders').where({ id: order.id }).first());
  });
}

async function listOrdersForPhotographer(photographerId, limit = 25) {
  const rows = await db('storage_upgrade_orders as o')
    .leftJoin('storage_tiers as t', 't.id', 'o.to_tier_id')
    .where('o.photographer_id', Number(photographerId))
    .orderBy('o.created_at', 'desc')
    .limit(limit)
    .select('o.*', 't.name as tier_name');
  return rows.map((row) => formatOrder(row, { tier_name: row.tier_name || null }));
}

async function getOverview() {
  if (!(await tablesReady())) {
    return { ready: false, enforcement: false, pool: null, tiers: [], photographers: [], alerts: [], orders: [] };
  }
  await cancelExpiredPendingOrders(db).catch(() => {});
  await releaseExpiredReservations(db).catch(() => {});
  const admins = await db('admin_users as a')
    .leftJoin('roles as r', 'r.id', 'a.role_id')
    .orderBy('a.is_active', 'desc').orderBy('a.id', 'asc')
    .select('a.id', 'a.username', 'a.email', 'a.is_active', 'r.name as role_name');
  const existingRows = await db('photographer_storage').pluck('photographer_id');
  const existing = new Set(existingRows.map(Number));
  for (const admin of admins) {
    if (!existing.has(Number(admin.id))) {
      try { await ensurePhotographerRow(db, admin.id); } catch (err) { logger.warn('storage row ensure failed', { adminId: admin.id, error: err.message }); }
    }
  }
  const rows = await db('photographer_storage as ps')
    .leftJoin('storage_tiers as t', 't.id', 'ps.tier_id')
    .select('ps.*', 't.name as tier_name', 't.price_cents as tier_price_cents', 't.currency as tier_currency');
  const rowByAdmin = new Map(rows.map((r) => [Number(r.photographer_id), r]));
  const tiers = await listTiers();
  const pool = await poolSnapshot(db);

  const photographers = admins.map((admin) => {
    const row = rowByAdmin.get(Number(admin.id));
    const quota = asNumber(row?.quota_bytes);
    const used = asNumber(row?.used_bytes);
    const reserved = asNumber(row?.reserved_bytes);
    return {
      photographer_id: Number(admin.id),
      username: admin.username,
      email: admin.email,
      role: admin.role_name || 'admin',
      is_active: Boolean(Number(admin.is_active)),
      tier_id: row?.tier_id == null ? null : Number(row.tier_id),
      tier_name: row?.tier_name || null,
      quota_bytes: quota,
      used_bytes: used,
      reserved_bytes: reserved,
      available_bytes: Math.max(0, quota - used - reserved),
      usage_percent: quota > 0 ? Math.round((used / quota) * 1000) / 10 : 0,
      warning: warningLevel(used, quota),
      stripe_customer_ref: null,
    };
  }).sort((a, b) => b.used_bytes - a.used_bytes);

  const alerts = await db('storage_alerts as a')
    .leftJoin('admin_users as u', 'u.id', 'a.photographer_id')
    .leftJoin('storage_upgrade_orders as o', 'o.id', 'a.order_id')
    .whereNull('a.acknowledged_at')
    .orderBy('a.created_at', 'desc').limit(100)
    .select('a.*', 'u.email as photographer_email', 'o.status as order_status', 'o.amount_cents as order_amount_cents', 'o.currency as order_currency');

  const orders = await db('storage_upgrade_orders as o')
    .leftJoin('admin_users as u', 'u.id', 'o.photographer_id')
    .leftJoin('storage_tiers as ft', 'ft.id', 'o.from_tier_id')
    .leftJoin('storage_tiers as tt', 'tt.id', 'o.to_tier_id')
    .orderBy('o.created_at', 'desc').limit(100)
    .select('o.*', 'u.email as photographer_email', 'u.username as photographer_username',
      'ft.name as from_tier_name', 'tt.name as to_tier_name');

  return {
    ready: true,
    enforcement: pool.enforcement,
    pool,
    tiers,
    photographers,
    alerts: alerts.map((a) => ({ ...a, id: Number(a.id), photographer_id: a.photographer_id == null ? null : Number(a.photographer_id) })),
    orders: orders.map((o) => formatOrder(o, {
      photographer_email: o.photographer_email || null,
      photographer_username: o.photographer_username || null,
      from_tier_name: o.from_tier_name || null,
      to_tier_name: o.to_tier_name || null,
    })),
  };
}

async function acknowledgeAlert(alertId) {
  const id = Number(alertId);
  if (!Number.isInteger(id)) throw new StorageQuotaError('STORAGE_INVALID', 'Invalid alert id', 400);
  const updated = await db('storage_alerts').where({ id }).whereNull('acknowledged_at').update({ acknowledged_at: new Date().toISOString() });
  return { acknowledged: Boolean(updated) };
}

async function reconcileUsage() {
  if (!(await tablesReady())) return { reconciled: false };
  if (isPg(db)) {
    await db.raw('SELECT storage_backfill_usage()');
    return { reconciled: true };
  }
  const admins = await db('admin_users').pluck('id');
  for (const id of admins) {
    const used = await computeUsed(db, id);
    const row = await db('photographer_storage').where({ photographer_id: id }).first();
    if (row) {
      await db('photographer_storage').where({ photographer_id: id }).update({
        used_bytes: used, quota_bytes: Math.max(asNumber(row.quota_bytes), used), updated_at: new Date().toISOString(),
      });
    } else if (used > 0) {
      await db('photographer_storage').insert({ photographer_id: id, tier_id: null, quota_bytes: used, used_bytes: used, reserved_bytes: 0 }).onConflict('photographer_id').ignore();
    }
  }
  return { reconciled: true };
}

module.exports = {
  StorageQuotaError,
  MESSAGES,
  WARN_RATIO, CRITICAL_RATIO, MAX_BYTES,
  formatBytes,
  isPg,
  tablesReady, resetReadyCache,
  getPool, isEnabled, poolSnapshot,
  resolveOwner, computeUsed, ensurePhotographerRow,
  reserveForPhotographer, reserveForUpload, commitReservation, releaseReservation, releaseExpiredReservations,
  listTiers, getTier, createTier, updateTier, retireTier, setPoolCapacity,
  allocateTier, allocateTierInTrx,
  getPhotographerStatus, listOrdersForPhotographer, formatOrder,
  createUpgradeOrder, applyOrderPaid, cancelOrder,
  raiseAlert, getOverview, acknowledgeAlert, reconcileUsage,
  cancelExpiredPendingOrders, warningLevel,
};

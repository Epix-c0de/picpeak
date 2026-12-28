/**
 * Migration 412: server-enforced per-photographer storage quota.
 *
 * Tables (in the current schema, so a dedicated `DB_SCHEMA=picpeak` in the
 * shared Supabase database keeps them out of `public` and away from the
 * split-app `public.storage_tiers`):
 *
 *   storage_pool          singleton: total pool capacity
 *   storage_tiers         sellable plans: quota_bytes / price_cents
 *   photographer_storage  per admin_users.id: tier, quota, used, reserved
 *   storage_reservations  in-flight upload holds (atomic reserve/commit/release)
 *   storage_upgrade_orders  payment -> allocation ledger (idempotent callbacks)
 *   storage_alerts        superadmin alerts (pool full while upgrades waiting)
 *
 * Ownership follows PicPeak's gallery model: photos belong to the owner of
 * their event (`events.created_by`), falling back to the first super_admin for
 * legacy ownerless events. Only `source_origin = 'managed'` originals count
 * (`photos.size_bytes`); thumbnails, previews, heroes and external-reference
 * rows never do.
 *
 * `used_bytes` is kept in step by a trigger on `photos` (insert/update/delete)
 * so every upload, replacement, delete, purge and restore path is covered.
 * Upload routes reserve bytes BEFORE writing the original, and commit/release
 * the hold around the row insert via `reserve_storage` /
 * `commit_storage_reservation` / `release_storage_reservation`.
 *
 * On PostgreSQL the schema and PL/pgSQL functions are authoritative. On
 * SQLite (dev/tests) the tables are created and `services/storageQuota.js`
 * performs the same checks in transactions.
 */
const { createTableIfNotExists } = require('../helpers');

const PG_SQL = [
  // A shared-schema collision must fail loudly, never silently bind the
  // split-app storage_tiers (storage_mb / price_kes) as if it were ours.
  `DO $$
   BEGIN
     IF EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = current_schema() AND table_name = 'storage_tiers'
     ) AND NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'storage_tiers'
         AND column_name = 'quota_bytes'
     ) THEN
       RAISE EXCEPTION 'storage_tiers already exists in schema % with a different shape (shared split-app table). Point PicPeak at its own schema with DB_SCHEMA (e.g. DB_SCHEMA=picpeak) or a dedicated database before running migration 412.', current_schema();
     END IF;
   END $$;`,

  `CREATE TABLE IF NOT EXISTS storage_pool (
     id smallint PRIMARY KEY,
     capacity_bytes bigint NOT NULL DEFAULT 0 CHECK (capacity_bytes >= 0),
     updated_at timestamptz NOT NULL DEFAULT now(),
     updated_by integer REFERENCES admin_users(id) ON DELETE SET NULL
   );`,
  `INSERT INTO storage_pool (id, capacity_bytes) VALUES (1, 0)
   ON CONFLICT (id) DO NOTHING;`,

  `CREATE TABLE IF NOT EXISTS storage_tiers (
     id serial PRIMARY KEY,
     name text NOT NULL,
     quota_bytes bigint NOT NULL CHECK (quota_bytes > 0),
     price_cents bigint NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
     currency text NOT NULL DEFAULT 'KES',
     is_active boolean NOT NULL DEFAULT true,
     sort_order integer NOT NULL DEFAULT 0,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   );`,

  `CREATE TABLE IF NOT EXISTS photographer_storage (
     photographer_id integer PRIMARY KEY REFERENCES admin_users(id) ON DELETE CASCADE,
     tier_id integer REFERENCES storage_tiers(id) ON DELETE SET NULL,
     quota_bytes bigint NOT NULL DEFAULT 0 CHECK (quota_bytes >= 0),
     used_bytes bigint NOT NULL DEFAULT 0 CHECK (used_bytes >= 0),
     reserved_bytes bigint NOT NULL DEFAULT 0 CHECK (reserved_bytes >= 0),
     updated_at timestamptz NOT NULL DEFAULT now(),
     CONSTRAINT photographer_storage_used_within_quota CHECK (used_bytes <= quota_bytes)
   );`,

  `CREATE TABLE IF NOT EXISTS storage_reservations (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     photographer_id integer NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
     bytes bigint NOT NULL CHECK (bytes > 0),
     state text NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved', 'committed', 'released', 'expired')),
     created_at timestamptz NOT NULL DEFAULT now(),
     expires_at timestamptz NOT NULL DEFAULT now() + interval '2 hours',
     settled_at timestamptz
   );`,
  `CREATE INDEX IF NOT EXISTS idx_storage_reservations_open
     ON storage_reservations (photographer_id, state, expires_at);`,

  `CREATE TABLE IF NOT EXISTS storage_upgrade_orders (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     photographer_id integer NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
     from_tier_id integer REFERENCES storage_tiers(id) ON DELETE SET NULL,
     to_tier_id integer NOT NULL REFERENCES storage_tiers(id),
     from_quota_bytes bigint NOT NULL DEFAULT 0,
     quota_delta_bytes bigint NOT NULL CHECK (quota_delta_bytes > 0),
     amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
     currency text NOT NULL DEFAULT 'KES',
     status text NOT NULL DEFAULT 'pending'
       CHECK (status IN ('pending', 'paid', 'applied', 'cancelled', 'failed')),
     provider text,
     provider_ref text,
     checkout_session_id text,
     last_error text,
     expires_at timestamptz,
     created_at timestamptz NOT NULL DEFAULT now(),
     paid_at timestamptz,
     applied_at timestamptz,
     updated_at timestamptz NOT NULL DEFAULT now()
   );`,
  `CREATE INDEX IF NOT EXISTS idx_storage_upgrade_orders_user
     ON storage_upgrade_orders (photographer_id, created_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_storage_upgrade_orders_pending
     ON storage_upgrade_orders (status) WHERE status IN ('pending', 'paid');`,

  `CREATE TABLE IF NOT EXISTS storage_alerts (
     id serial PRIMARY KEY,
     kind text NOT NULL,
     message text NOT NULL,
     photographer_id integer REFERENCES admin_users(id) ON DELETE SET NULL,
     order_id uuid REFERENCES storage_upgrade_orders(id) ON DELETE SET NULL,
     created_at timestamptz NOT NULL DEFAULT now(),
     acknowledged_at timestamptz
   );`,

  // An upload object remembers the quota hold created before its original was
  // written, so commit and cleanup settle exactly that hold.
  `DO $$
   BEGIN
     IF EXISTS (SELECT 1 FROM information_schema.tables
                WHERE table_schema = current_schema() AND table_name = 'public_upload_objects') THEN
       ALTER TABLE public_upload_objects ADD COLUMN IF NOT EXISTS storage_reservation_id uuid;
     END IF;
   END $$;`,

  // Owner of an event's managed originals. Ownerless (legacy/system) events
  // fall back to the first super_admin account.
  `CREATE OR REPLACE FUNCTION storage_owner_for_event(p_event_id integer) RETURNS integer
   LANGUAGE sql STABLE AS $$
     SELECT COALESCE(
       e.created_by,
       (SELECT a.id FROM admin_users a JOIN roles r ON r.id = a.role_id
         WHERE r.name = 'super_admin' ORDER BY a.is_active DESC, a.id LIMIT 1)
     )
     FROM events e WHERE e.id = p_event_id
   $$;`,

  // Keep photographer_storage.used_bytes in step with managed photo rows.
  `CREATE OR REPLACE FUNCTION photos_storage_usage_sync() RETURNS trigger
   LANGUAGE plpgsql AS $$
   DECLARE
     v_old_owner integer := NULL;
     v_new_owner integer := NULL;
     v_old_bytes bigint := 0;
     v_new_bytes bigint := 0;
     v_enabled boolean := false;
   BEGIN
     IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.source_origin = 'managed' THEN
       v_old_owner := storage_owner_for_event(OLD.event_id);
       v_old_bytes := COALESCE(OLD.size_bytes, 0);
     END IF;
     IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.source_origin = 'managed' THEN
       v_new_owner := storage_owner_for_event(NEW.event_id);
       v_new_bytes := COALESCE(NEW.size_bytes, 0);
     END IF;

     SELECT capacity_bytes > 0 INTO v_enabled FROM storage_pool WHERE id = 1;
     IF NOT COALESCE(v_enabled, false) THEN
       -- Enforcement off (no pool configured): only keep existing rows in step.
       IF TG_OP = 'INSERT' THEN
         IF v_new_owner IS NOT NULL AND v_new_bytes > 0 THEN
           UPDATE photographer_storage
             SET used_bytes = used_bytes + v_new_bytes, updated_at = now()
             WHERE photographer_id = v_new_owner;
         END IF;
         RETURN NEW;
       ELSIF TG_OP = 'DELETE' THEN
         IF v_old_owner IS NOT NULL AND v_old_bytes > 0 THEN
           UPDATE photographer_storage
             SET used_bytes = GREATEST(0, used_bytes - v_old_bytes), updated_at = now()
             WHERE photographer_id = v_old_owner;
         END IF;
         RETURN OLD;
       ELSE
         IF v_old_owner IS NOT DISTINCT FROM v_new_owner THEN
           IF v_new_owner IS NOT NULL AND v_new_bytes <> v_old_bytes THEN
             UPDATE photographer_storage
               SET used_bytes = GREATEST(0, used_bytes + (v_new_bytes - v_old_bytes)), updated_at = now()
               WHERE photographer_id = v_new_owner;
           END IF;
         ELSE
           IF v_old_owner IS NOT NULL AND v_old_bytes > 0 THEN
             UPDATE photographer_storage
               SET used_bytes = GREATEST(0, used_bytes - v_old_bytes), updated_at = now()
               WHERE photographer_id = v_old_owner;
           END IF;
           IF v_new_owner IS NOT NULL AND v_new_bytes > 0 THEN
             UPDATE photographer_storage
               SET used_bytes = used_bytes + v_new_bytes, updated_at = now()
               WHERE photographer_id = v_new_owner;
           END IF;
         END IF;
         RETURN NEW;
       END IF;
     END IF;

     -- With enforcement on, an owner without a row gets one at zero quota:
     -- the insert then has to fit or the check constraint aborts it.
     IF v_new_owner IS NOT NULL AND v_new_bytes > 0 THEN
       INSERT INTO photographer_storage (photographer_id, quota_bytes, used_bytes)
       VALUES (v_new_owner, 0, 0)
       ON CONFLICT (photographer_id) DO NOTHING;
     END IF;

     IF TG_OP = 'INSERT' THEN
       IF v_new_owner IS NOT NULL AND v_new_bytes > 0 THEN
         UPDATE photographer_storage
           SET used_bytes = used_bytes + v_new_bytes, updated_at = now()
           WHERE photographer_id = v_new_owner;
       END IF;
       RETURN NEW;
     ELSIF TG_OP = 'DELETE' THEN
       IF v_old_owner IS NOT NULL AND v_old_bytes > 0 THEN
         UPDATE photographer_storage
           SET used_bytes = GREATEST(0, used_bytes - v_old_bytes), updated_at = now()
           WHERE photographer_id = v_old_owner;
       END IF;
       RETURN OLD;
     ELSE
       IF v_old_owner IS NOT DISTINCT FROM v_new_owner THEN
         IF v_new_owner IS NOT NULL AND v_new_bytes <> v_old_bytes THEN
           UPDATE photographer_storage
             SET used_bytes = GREATEST(0, used_bytes + (v_new_bytes - v_old_bytes)), updated_at = now()
             WHERE photographer_id = v_new_owner;
         END IF;
       ELSE
         IF v_old_owner IS NOT NULL AND v_old_bytes > 0 THEN
           UPDATE photographer_storage
             SET used_bytes = GREATEST(0, used_bytes - v_old_bytes), updated_at = now()
             WHERE photographer_id = v_old_owner;
         END IF;
         IF v_new_owner IS NOT NULL AND v_new_bytes > 0 THEN
           INSERT INTO photographer_storage (photographer_id, quota_bytes, used_bytes)
           VALUES (v_new_owner, 0, 0)
           ON CONFLICT (photographer_id) DO NOTHING;
           UPDATE photographer_storage
             SET used_bytes = used_bytes + v_new_bytes, updated_at = now()
             WHERE photographer_id = v_new_owner;
         END IF;
       END IF;
       RETURN NEW;
     END IF;
   END $$;`,
  `DROP TRIGGER IF EXISTS photos_storage_usage_sync ON photos;`,
  `CREATE TRIGGER photos_storage_usage_sync
     AFTER INSERT OR UPDATE OR DELETE ON photos
     FOR EACH ROW EXECUTE FUNCTION photos_storage_usage_sync();`,

  // Recompute used_bytes from the managed photo rows. Existing usage is
  // grandfathered: quota_bytes is raised to at least used + reserved so a
  // photographer who already has galleries is never locked out or over-quota.
  `CREATE OR REPLACE FUNCTION storage_backfill_usage() RETURNS void
   LANGUAGE plpgsql AS $$
   BEGIN
     INSERT INTO photographer_storage (photographer_id, tier_id, quota_bytes, used_bytes)
     SELECT u.photographer_id, NULL, u.used, u.used
     FROM (
       SELECT storage_owner_for_event(p.event_id) AS photographer_id,
              COALESCE(SUM(p.size_bytes), 0)::bigint AS used
       FROM photos p
       WHERE p.source_origin = 'managed' AND COALESCE(p.size_bytes, 0) > 0
       GROUP BY 1
     ) u
     WHERE u.photographer_id IS NOT NULL
     ON CONFLICT (photographer_id) DO UPDATE
       SET used_bytes = EXCLUDED.used_bytes,
           quota_bytes = GREATEST(photographer_storage.quota_bytes,
                                  EXCLUDED.used_bytes,
                                  EXCLUDED.used_bytes + photographer_storage.reserved_bytes),
           updated_at = now();

     UPDATE photographer_storage ps
       SET used_bytes = 0, updated_at = now()
     WHERE NOT EXISTS (
       SELECT 1 FROM photos p
       WHERE p.source_origin = 'managed' AND COALESCE(p.size_bytes, 0) > 0
         AND storage_owner_for_event(p.event_id) = ps.photographer_id
     );
   END $$;`,

  // Release holds whose upload process died or whose lease lapsed.
  `CREATE OR REPLACE FUNCTION release_expired_storage_reservations(p_user integer DEFAULT NULL)
   RETURNS integer LANGUAGE plpgsql AS $$
   DECLARE
     r record;
     v_count integer := 0;
   BEGIN
     FOR r IN
       UPDATE storage_reservations
         SET state = 'expired', settled_at = now()
         WHERE state = 'reserved' AND expires_at < now()
           AND (p_user IS NULL OR photographer_id = p_user)
         RETURNING photographer_id, bytes
     LOOP
       UPDATE photographer_storage
         SET reserved_bytes = GREATEST(0, reserved_bytes - r.bytes), updated_at = now()
         WHERE photographer_id = r.photographer_id;
       v_count := v_count + 1;
     END LOOP;
     RETURN v_count;
   END $$;`,

  // Atomic tier allocation. Locks the pool row (serialising every allocation),
  // rejects a tier below current usage and rejects upgrades that do not fit
  // the pool capacity. Re-allocating the same tier is a no-op (idempotent for
  // duplicate payment callbacks).
  `CREATE OR REPLACE FUNCTION allocate_tier(p_user integer, p_tier integer)
   RETURNS photographer_storage LANGUAGE plpgsql AS $$
   DECLARE
     v_pool storage_pool%ROWTYPE;
     v_tier storage_tiers%ROWTYPE;
     v_row photographer_storage%ROWTYPE;
     v_used bigint;
     v_allocated bigint;
   BEGIN
     IF p_user IS NULL OR p_tier IS NULL THEN
       RAISE EXCEPTION 'storage_invalid_arguments' USING ERRCODE = '22023';
     END IF;
     IF NOT EXISTS (SELECT 1 FROM admin_users WHERE id = p_user) THEN
       RAISE EXCEPTION 'photographer_not_found' USING ERRCODE = 'P0002';
     END IF;
     SELECT * INTO v_pool FROM storage_pool WHERE id = 1 FOR UPDATE;
     IF NOT FOUND THEN
       RAISE EXCEPTION 'storage_pool_missing' USING ERRCODE = 'P0002';
     END IF;
     SELECT * INTO v_tier FROM storage_tiers WHERE id = p_tier AND is_active;
     IF NOT FOUND THEN
       RAISE EXCEPTION 'storage_tier_not_found' USING ERRCODE = 'P0002';
     END IF;

     SELECT * INTO v_row FROM photographer_storage WHERE photographer_id = p_user FOR UPDATE;
     IF NOT FOUND THEN
       SELECT COALESCE(SUM(p.size_bytes), 0)::bigint INTO v_used
       FROM photos p
       WHERE p.source_origin = 'managed' AND storage_owner_for_event(p.event_id) = p_user;
       INSERT INTO photographer_storage (photographer_id, tier_id, quota_bytes, used_bytes)
       VALUES (p_user, NULL, v_used, v_used)
       ON CONFLICT (photographer_id) DO NOTHING;
       SELECT * INTO v_row FROM photographer_storage WHERE photographer_id = p_user FOR UPDATE;
     END IF;

     IF v_row.tier_id = v_tier.id AND v_row.quota_bytes = v_tier.quota_bytes THEN
       RETURN v_row;
     END IF;

     IF v_tier.quota_bytes < v_row.used_bytes THEN
       RAISE EXCEPTION 'storage_downgrade_below_usage' USING ERRCODE = 'P0001',
         DETAIL = format('used_bytes=%s requested_quota_bytes=%s', v_row.used_bytes, v_tier.quota_bytes);
     END IF;

     SELECT COALESCE(SUM(quota_bytes), 0)::bigint INTO v_allocated
     FROM photographer_storage WHERE photographer_id <> p_user;

     IF v_allocated + v_tier.quota_bytes > v_pool.capacity_bytes THEN
       RAISE EXCEPTION 'storage_pool_full' USING ERRCODE = 'P0001',
         DETAIL = format('capacity_bytes=%s allocated_others_bytes=%s requested_quota_bytes=%s',
                         v_pool.capacity_bytes, v_allocated, v_tier.quota_bytes);
     END IF;

     UPDATE photographer_storage
       SET tier_id = v_tier.id, quota_bytes = v_tier.quota_bytes, updated_at = now()
       WHERE photographer_id = p_user
       RETURNING * INTO v_row;
     RETURN v_row;
   END $$;`,

  // Atomic hold. Returns NULL when the quota system is switched off (no pool
  // capacity configured), otherwise raises storage_quota_exceeded unless
  // used + reserved + bytes fits the photographer's quota.
  `CREATE OR REPLACE FUNCTION reserve_storage(p_user integer, p_bytes bigint)
   RETURNS storage_reservations LANGUAGE plpgsql AS $$
   DECLARE
     v_pool storage_pool%ROWTYPE;
     v_row photographer_storage%ROWTYPE;
     v_res storage_reservations%ROWTYPE;
   BEGIN
     IF p_bytes IS NULL OR p_bytes <= 0 THEN
       RAISE EXCEPTION 'storage_invalid_bytes' USING ERRCODE = '22023';
     END IF;
     SELECT * INTO v_pool FROM storage_pool WHERE id = 1;
     IF NOT FOUND OR v_pool.capacity_bytes <= 0 THEN
       RETURN NULL;
     END IF;

     PERFORM release_expired_storage_reservations(p_user);

     SELECT * INTO v_row FROM photographer_storage WHERE photographer_id = p_user FOR UPDATE;
     IF NOT FOUND THEN
       SELECT COALESCE(SUM(p.size_bytes), 0)::bigint INTO v_row.used_bytes
       FROM photos p
       WHERE p.source_origin = 'managed' AND COALESCE(p.size_bytes, 0) > 0
         AND storage_owner_for_event(p.event_id) = p_user;
       INSERT INTO photographer_storage (photographer_id, tier_id, quota_bytes, used_bytes)
       VALUES (p_user, NULL, v_row.used_bytes, v_row.used_bytes)
       ON CONFLICT (photographer_id) DO NOTHING;
       SELECT * INTO v_row FROM photographer_storage WHERE photographer_id = p_user FOR UPDATE;
     END IF;
     IF v_row.quota_bytes <= 0
        OR v_row.used_bytes + v_row.reserved_bytes + p_bytes > v_row.quota_bytes THEN
       RAISE EXCEPTION 'storage_quota_exceeded' USING ERRCODE = 'P0001',
         DETAIL = format('used_bytes=%s reserved_bytes=%s quota_bytes=%s requested_bytes=%s',
                         COALESCE(v_row.used_bytes, 0), COALESCE(v_row.reserved_bytes, 0),
                         COALESCE(v_row.quota_bytes, 0), p_bytes);
     END IF;

     UPDATE photographer_storage
       SET reserved_bytes = reserved_bytes + p_bytes, updated_at = now()
       WHERE photographer_id = p_user;

     INSERT INTO storage_reservations (photographer_id, bytes)
     VALUES (p_user, p_bytes)
     RETURNING * INTO v_res;
     RETURN v_res;
   END $$;`,

  `CREATE OR REPLACE FUNCTION reserve_storage_for_event(p_event_id integer, p_bytes bigint)
   RETURNS storage_reservations LANGUAGE plpgsql AS $$
   DECLARE
     v_owner integer;
     v_enabled boolean;
   BEGIN
     SELECT capacity_bytes > 0 INTO v_enabled FROM storage_pool WHERE id = 1;
     IF NOT COALESCE(v_enabled, false) THEN
       RETURN NULL;
     END IF;
     v_owner := storage_owner_for_event(p_event_id);
     IF v_owner IS NULL THEN
       RAISE EXCEPTION 'storage_owner_missing' USING ERRCODE = 'P0001',
         DETAIL = format('event_id=%s', p_event_id);
     END IF;
     RETURN reserve_storage(v_owner, p_bytes);
   END $$;`,

  `CREATE OR REPLACE FUNCTION commit_storage_reservation(p_id uuid) RETURNS boolean
   LANGUAGE plpgsql AS $$
   DECLARE
     v_res storage_reservations%ROWTYPE;
   BEGIN
     UPDATE storage_reservations
       SET state = 'committed', settled_at = now()
       WHERE id = p_id AND state = 'reserved'
       RETURNING * INTO v_res;
     IF NOT FOUND THEN
       IF EXISTS (SELECT 1 FROM storage_reservations WHERE id = p_id) THEN
         RETURN false;
       END IF;
       RAISE EXCEPTION 'storage_reservation_not_found' USING ERRCODE = 'P0002';
     END IF;
     UPDATE photographer_storage
       SET reserved_bytes = GREATEST(0, reserved_bytes - v_res.bytes), updated_at = now()
       WHERE photographer_id = v_res.photographer_id;
     RETURN true;
   END $$;`,

  `CREATE OR REPLACE FUNCTION release_storage_reservation(p_id uuid) RETURNS boolean
   LANGUAGE plpgsql AS $$
   DECLARE
     v_res storage_reservations%ROWTYPE;
   BEGIN
     UPDATE storage_reservations
       SET state = 'released', settled_at = now()
       WHERE id = p_id AND state = 'reserved'
       RETURNING * INTO v_res;
     IF NOT FOUND THEN
       IF EXISTS (SELECT 1 FROM storage_reservations WHERE id = p_id) THEN
         RETURN false;
       END IF;
       RAISE EXCEPTION 'storage_reservation_not_found' USING ERRCODE = 'P0002';
     END IF;
     UPDATE photographer_storage
       SET reserved_bytes = GREATEST(0, reserved_bytes - v_res.bytes), updated_at = now()
       WHERE photographer_id = v_res.photographer_id;
     RETURN true;
   END $$;`,
];

async function upSqlite(knex) {
  await createTableIfNotExists(knex, 'storage_pool', (t) => {
    t.integer('id').primary();
    t.bigInteger('capacity_bytes').notNullable().defaultTo(0);
    t.timestamp('updated_at').defaultTo(knex.fn.now());
    t.integer('updated_by');
  });
  await createTableIfNotExists(knex, 'storage_tiers', (t) => {
    t.increments('id').primary();
    t.text('name').notNullable();
    t.bigInteger('quota_bytes').notNullable();
    t.bigInteger('price_cents').notNullable().defaultTo(0);
    t.text('currency').notNullable().defaultTo('KES');
    t.boolean('is_active').notNullable().defaultTo(true);
    t.integer('sort_order').notNullable().defaultTo(0);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });
  await createTableIfNotExists(knex, 'photographer_storage', (t) => {
    t.integer('photographer_id').primary();
    t.integer('tier_id');
    t.bigInteger('quota_bytes').notNullable().defaultTo(0);
    t.bigInteger('used_bytes').notNullable().defaultTo(0);
    t.bigInteger('reserved_bytes').notNullable().defaultTo(0);
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });
  await createTableIfNotExists(knex, 'storage_reservations', (t) => {
    t.text('id').primary();
    t.integer('photographer_id').notNullable();
    t.bigInteger('bytes').notNullable();
    t.text('state').notNullable().defaultTo('reserved');
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('expires_at');
    t.timestamp('settled_at');
  });
  await createTableIfNotExists(knex, 'storage_upgrade_orders', (t) => {
    t.text('id').primary();
    t.integer('photographer_id').notNullable();
    t.integer('from_tier_id');
    t.integer('to_tier_id').notNullable();
    t.bigInteger('from_quota_bytes').notNullable().defaultTo(0);
    t.bigInteger('quota_delta_bytes').notNullable();
    t.bigInteger('amount_cents').notNullable();
    t.text('currency').notNullable().defaultTo('KES');
    t.text('status').notNullable().defaultTo('pending');
    t.text('provider');
    t.text('provider_ref');
    t.text('checkout_session_id');
    t.text('last_error');
    t.timestamp('expires_at');
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('paid_at');
    t.timestamp('applied_at');
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });
  await createTableIfNotExists(knex, 'storage_alerts', (t) => {
    t.increments('id').primary();
    t.text('kind').notNullable();
    t.text('message').notNullable();
    t.integer('photographer_id');
    t.text('order_id');
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('acknowledged_at');
  });
  const pool = await knex('storage_pool').where({ id: 1 }).first();
  if (!pool) await knex('storage_pool').insert({ id: 1, capacity_bytes: 0 });
  if (await knex.schema.hasTable('public_upload_objects') && !(await knex.schema.hasColumn('public_upload_objects', 'storage_reservation_id'))) {
    await knex.schema.alterTable('public_upload_objects', (t) => { t.text('storage_reservation_id'); });
  }
}

async function up(knex) {
  if (knex.client.config.client !== 'pg') return upSqlite(knex);
  for (const statement of PG_SQL) {
    await knex.raw(statement);
  }
  // Backfill existing managed originals (no-op when there are none).
  await knex.raw('SELECT storage_backfill_usage()');
}

async function down(knex) {
  if (knex.client.config.client === 'pg') {
    await knex.raw('DROP TRIGGER IF EXISTS photos_storage_usage_sync ON photos');
    for (const fn of [
      'storage_owner_for_event(integer)', 'photos_storage_usage_sync()',
      'storage_backfill_usage()', 'release_expired_storage_reservations(integer)',
      'allocate_tier(integer, integer)', 'reserve_storage(integer, bigint)',
      'reserve_storage_for_event(integer, bigint)',
      'commit_storage_reservation(uuid)', 'release_storage_reservation(uuid)',
    ]) {
      await knex.raw(`DROP FUNCTION IF EXISTS ${fn}`);
    }
  }
  for (const table of ['storage_alerts', 'storage_upgrade_orders', 'storage_reservations',
    'photographer_storage', 'storage_tiers', 'storage_pool']) {
    await knex.schema.dropTableIfExists(table);
  }
}

exports.up = up;
exports.down = down;

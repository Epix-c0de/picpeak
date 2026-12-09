/**
 * Bridge outbound mirror tests (src/ext/mirror.js).
 *
 * Two layers:
 *  1. mapEventToGallery/deriveStatus — pure mapping against the LIVE
 *     Supabase galleries shape (NOT NULL identity, no status column,
 *     lifecycle in picpeak_status).
 *  2. run() — a full mirror cycle against a seeded SQLite events table
 *     with `fetch` stubbed at the one network seam (restFetch), asserting
 *     insert / unchanged / PATCH-on-change behaviour and the change-sync
 *     contract (picpeak_synced_at only moves when content moved).
 *
 * bootCrmDb() must run before the module under test is required — db.js
 * reads TEST_DATABASE_PATH at module init (see crmDb.js header).
 */

const { bootCrmDb } = require('../integration/helpers/crmDb');

// bootCrmDb runs all 222 core migrations in beforeAll; on this Windows
// machine the chain measures ~325s standalone (107_crm_consolidated 26s,
// 193 24s, 234 16.5s …). Under Jest it's slower still: module
// instrumentation + two workers running the chain in parallel pushed even
// 420s over budget (observed: both suites timed out at 420s / 423s wall).
// Run with --runInBand and 900s. Upstream pins 120s in jest.config.js
// (their CI runners finish inside it); raise it here, in this Epix-owned
// file, instead of touching upstream config.
jest.setTimeout(900000);

const SUPABASE_URL = 'https://unit-bridge.supabase.co';
const CLIENT_UUID = 'c0000000-0000-4000-8000-000000000001';

describe('ext/mirror', () => {
  let db, cleanup, mirror;
  let storedGalleries;
  let fetchCalls;

  const ok = (body, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' }
    });

  /** One stubbed Supabase: identity rows pre-exist, galleries mirror a Map. */
  function installFetchStub() {
    fetchCalls = [];
    const impl = async (url, init = {}) => {
      const method = (init.method || 'GET').toUpperCase();
      const u = String(url);
      const body = init.body ? JSON.parse(init.body) : null;
      fetchCalls.push({ method, url: u, body });

      if (u.includes('/rest/v1/user_profiles?')) {
        return ok([{ id: mirror.BRIDGE_ADMIN_ID }]);
      }
      if (u.includes('/rest/v1/clients?id=eq.')) {
        return ok([{ id: mirror.BRIDGE_CLIENT_ID }]); // fallback client exists
      }
      if (u.includes('/rest/v1/clients?')) {
        return ok([{ id: CLIENT_UUID }]); // every customer resolves
      }
      if (u.includes('/rest/v1/clients') && method === 'POST') {
        return ok([{ id: CLIENT_UUID, ...body }], 201);
      }
      if (u.includes('/rest/v1/galleries?') && method === 'GET') {
        const m = u.match(/picpeak_event_id=eq\.(\d+)/);
        const row = m ? storedGalleries.get(Number(m[1])) : null;
        return ok(row ? [row] : []);
      }
      if (u.endsWith('/galleries') && method === 'POST') {
        storedGalleries.set(body.picpeak_event_id, { ...body });
        return ok([body], 201);
      }
      if (u.includes('/rest/v1/galleries?') && method === 'PATCH') {
        const m = u.match(/picpeak_event_id=eq\.(\d+)/);
        const id = Number(m[1]);
        storedGalleries.set(id, { ...(storedGalleries.get(id) || {}), ...body });
        return new Response(null, { status: 204 });
      }
      return ok({ message: `unexpected ${method} ${u}` }, 500);
    };
    jest.spyOn(global, 'fetch').mockImplementation(impl);
  }

  async function seedEvent(overrides = {}) {
    const slug = `wedding-test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const base = {
      // share_link and share_token are UNIQUE in events — derive both from
      // the slug so multi-event tests (dedupe) don't collide.
      slug,
      event_name: 'Test Wedding',
      event_type: 'wedding',
      event_date: '2026-12-05',
      customer_name: 'Jane Doe',
      customer_email: 'jane@example.com',
      customer_phone: '+254700000001',
      // NOT NULL in events (db.js initializeDatabase): password_hash has
      // no default; host/admin_email are defaulted by migration 073 but
      // are set explicitly here to match upstream fixture convention
      // (sqliteNullableEventDates.test.js, restoreService test).
      password_hash: 'x',
      host_email: 'host@example.com',
      admin_email: 'admin@example.com',
      share_link: `/gallery/test/${slug}`,
      share_token: `${slug}-token`,
      is_active: 1,
      is_archived: 0,
      is_draft: 0,
      expires_at: '2027-06-01T00:00:00.000Z',
      created_at: new Date().toISOString(),
      ...overrides
    };
    const inserted = await db('events').insert(base).returning('id');
    return inserted[0]?.id ?? inserted[0];
  }

  beforeAll(async () => {
    process.env.PICPEAK_SUPABASE_URL = SUPABASE_URL;
    process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY = 'service-role-unit-test';
    process.env.PICPEAK_BRIDGE_BATCH_SIZE = '50';
    ({ db, cleanup } = await bootCrmDb());
    mirror = require('../../src/ext/mirror');
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await cleanup();
  });

  beforeEach(async () => {
    await db('events').del();
    storedGalleries = new Map();
    installFetchStub();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // ── pure mapping ───────────────────────────────────────────────────

  describe('mapEventToGallery (pure)', () => {
    const baseEvent = {
      id: 7,
      slug: 'wedding-x',
      event_name: 'Wedding X',
      event_type: 'wedding',
      customer_name: 'Jane',
      customer_email: 'jane@example.com',
      customer_phone: null,
      share_link: '/gallery/wedding-x/tok',
      share_token: 'tok',
      is_active: 1,
      is_archived: 0,
      is_draft: 0,
      expires_at: null,
      created_at: '2026-12-01T00:00:00.000Z',
      photo_count: '3',
      total_size_bytes: '12345'
    };
    const opts = { clientId: CLIENT_UUID, nowIso: '2026-12-07T00:00:00.000Z' };

    test('published event maps onto the live galleries shape', () => {
      const g = mirror.mapEventToGallery(baseEvent, opts);
      expect(g).toMatchObject({
        picpeak_event_id: 7,
        picpeak_slug: 'wedding-x',
        picpeak_status: 'published',
        picpeak_synced_at: '2026-12-07T00:00:00.000Z',
        owner_admin_id: mirror.BRIDGE_ADMIN_ID,
        created_by_admin_id: mirror.BRIDGE_ADMIN_ID,
        client_id: CLIENT_UUID,
        name: 'Wedding X',
        gallery_title: 'Wedding X',
        client_name: 'Jane',
        access_code: 'tok',
        shoot_type: 'wedding',
        price: 0,
        is_paid: true,
        is_locked: false,
        is_active: true,
        total_photos: 3,
        expected_file_count: 3,
        estimated_total_size: 12345,
        upload_status: 'completed',
        sms_sent: false,
        whatsapp_sent: false,
        expires_at: null,
        created_at: '2026-12-01T00:00:00.000Z'
      });
    });

    test('draft → unpublished: status draft, inactive, unpaid', () => {
      const g = mirror.mapEventToGallery({ ...baseEvent, is_draft: 1 }, opts);
      expect(g.picpeak_status).toBe('draft');
      expect(g.is_active).toBe(false);
      expect(g.is_paid).toBe(false);
    });

    test('archived wins over everything', () => {
      const g = mirror.mapEventToGallery(
        { ...baseEvent, is_archived: 1, is_draft: 1 },
        opts
      );
      expect(g.picpeak_status).toBe('archived');
      expect(g.is_active).toBe(false);
    });

    test('past expiry → expired + inactive (time-dependent status)', () => {
      const g = mirror.mapEventToGallery(
        { ...baseEvent, expires_at: '2020-01-01T00:00:00.000Z' },
        opts
      );
      expect(g.picpeak_status).toBe('expired');
      expect(g.is_active).toBe(false);
    });

    test('missing event_name falls back to the slug', () => {
      const g = mirror.mapEventToGallery(
        { ...baseEvent, event_name: '', event_type: null },
        opts
      );
      expect(g.name).toBe('Event wedding-x');
      expect(g.shoot_type).toBeNull();
    });

    test('access_code falls back to random 32-hex without a share token', () => {
      const g = mirror.mapEventToGallery({ ...baseEvent, share_token: null }, opts);
      expect(g.access_code).toMatch(/^[0-9a-f]{32}$/);
      expect(mirror.accessCodeFor({ share_token: 'tok' })).toBe('tok');
    });

    test('no customer info → fixed fallback client, not null', () => {
      const g = mirror.mapEventToGallery(
        { ...baseEvent, customer_name: null, customer_email: null, customer_phone: null },
        opts
      );
      // clientId option wins; without it the fixed fallback is used
      expect(g.client_id).toBe(CLIENT_UUID);
      const g2 = mirror.mapEventToGallery(
        { ...baseEvent, customer_name: null, customer_email: null, customer_phone: null },
        { nowIso: opts.nowIso }
      );
      expect(g2.client_id).toBe(mirror.BRIDGE_CLIENT_ID);
    });

    test('shareUrl opt wins; sync fallback uses the stored share_link', () => {
      const withUrl = mirror.mapEventToGallery(baseEvent, {
        ...opts,
        shareUrl: 'https://photos.example.com/e/wedding-x'
      });
      expect(withUrl.picpeak_share_url).toBe('https://photos.example.com/e/wedding-x');
      const without = mirror.mapEventToGallery(baseEvent, opts);
      expect(without.picpeak_share_url).toBe('/gallery/wedding-x/tok');
    });

    test('resolveShareUrl awaits upstream (async) and survives a missing token', async () => {
      // buildShareLinkVariants is async and THROWS for a missing share
      // token — an unawaited call would leak an unhandled rejection that
      // kills Node >=15. resolveShareUrl must await and fall back.
      const withToken = await mirror.resolveShareUrl(baseEvent);
      expect(typeof withToken).toBe('string');
      expect(withToken.length).toBeGreaterThan(0);

      const noToken = await mirror.resolveShareUrl({
        ...baseEvent,
        share_token: null,
        share_link: '/gallery/fallback/tok'
      });
      expect(noToken).toBe('/gallery/fallback/tok');
    });
  });

  // ── full cycle against stubbed Supabase ────────────────────────────

  describe('run()', () => {
    test('inserts an event never mirrored before', async () => {
      const eventId = await seedEvent();

      const summary = await mirror.run();

      expect(summary).toMatchObject({ inserted: 1, updated: 0, unchanged: 0, errors: 0 });

      // access_code mirrors the event's share_token (stable across cycles)
      const seeded = await db('events').where({ id: eventId }).first();
      const posts = fetchCalls.filter((c) => c.method === 'POST' && c.url.endsWith('/galleries'));
      expect(posts).toHaveLength(1);
      expect(posts[0].body).toMatchObject({
        picpeak_event_id: eventId,
        name: 'Test Wedding',
        owner_admin_id: mirror.BRIDGE_ADMIN_ID,
        client_id: CLIENT_UUID,
        access_code: seeded.share_token,
        upload_status: 'completed',
        total_photos: 0
      });
      expect(storedGalleries.get(eventId)).toBeTruthy();
    });

    test('second cycle with no changes → unchanged, zero writes', async () => {
      await seedEvent();
      await mirror.run(); // insert
      const writesBefore = fetchCalls.filter((c) => c.method !== 'GET').length;

      const summary = await mirror.run();

      expect(summary).toMatchObject({ inserted: 0, updated: 0, unchanged: 1, errors: 0 });
      const writesAfter = fetchCalls.filter((c) => c.method !== 'GET').length;
      expect(writesAfter).toBe(writesBefore); // change-sync: a no-op poll is free
    });

    test('content change → PATCH with fresh picpeak_synced_at', async () => {
      const eventId = await seedEvent();
      await mirror.run(); // insert

      await db('events').where({ id: eventId }).update({ event_name: 'Renamed Shoot' });
      const summary = await mirror.run();

      expect(summary).toMatchObject({ updated: 1, inserted: 0, unchanged: 0, errors: 0 });
      const patches = fetchCalls.filter((c) => c.method === 'PATCH');
      expect(patches).toHaveLength(1);
      expect(patches[0].body).toMatchObject({ name: 'Renamed Shoot' });
      expect(patches[0].body.picpeak_synced_at).toBeTruthy();
      expect(storedGalleries.get(eventId).name).toBe('Renamed Shoot');
    });

    test('customer email dedupe: one client lookup per customer per cycle', async () => {
      await seedEvent({ customer_email: 'same@example.com' });
      await seedEvent({ customer_email: 'same@example.com' });

      const summary = await mirror.run();

      expect(summary.inserted).toBe(2);
      const clientLookups = fetchCalls.filter(
        (c) => c.method === 'GET' && c.url.includes('/rest/v1/clients?') && c.url.includes('email=eq')
      );
      expect(clientLookups).toHaveLength(1);
    });

    test('unconfigured bridge skips without touching the network', async () => {
      const savedUrl = process.env.PICPEAK_SUPABASE_URL;
      delete process.env.PICPEAK_SUPABASE_URL;
      jest.resetModules();
      const fresh = require('../../src/ext/mirror');
      try {
        expect(fresh.isConfigured()).toBe(false);
        const summary = await fresh.run();
        expect(summary).toMatchObject({ skipped: true, inserted: 0 });
        expect(fetchCalls).toHaveLength(0);
      } finally {
        process.env.PICPEAK_SUPABASE_URL = savedUrl;
        jest.resetModules();
        mirror = require('../../src/ext/mirror');
      }
    });
  });
});

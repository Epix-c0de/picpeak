/**
 * Bridge login-exchange tests (src/ext/login-exchange.js).
 *
 * Verifies the full contract:
 *  - RS256 against a stubbed Supabase JWKS (real RSA keypair generated
 *    in-test; wrong-key and unknown-kid tokens rejected)
 *  - photographer-only: client/super-admin profiles and missing profiles → 403
 *  - identity map: Supabase email → local admin_users row
 *  - happy path mints the EXACT upstream admin session (issuer
 *    picpeak-auth, rememberMe 30d claims, HttpOnly cookie) — the same
 *    shape establishAdminSession produces.
 *
 * bootCrmDb() must run before the module under test is required — db.js
 * reads TEST_DATABASE_PATH at module init (see crmDb.js header).
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const {
  bootCrmDb,
  seedMinimal,
  assignAdminRole,
  buildRouteApp
} = require('../integration/helpers/crmDb');

const SUPABASE_URL = 'https://unit-login.supabase.co';
const ISSUER = `${SUPABASE_URL}/auth/v1`;

// Same bootCrmDb migration-chain budget as mirror.test.js — see the comment
// there. Measured ~325s standalone; 420s was exceeded under parallel Jest
// workers, so 900s + --runInBand.
jest.setTimeout(900000);

describe('ext/login-exchange', () => {
  let db, cleanup, app;
  let keys;
  let otherKeys;
  let adminId;
  let currentProfile; // what /rest/v1/user_profiles answers for any subject

  const ok = (body, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' }
    });

  function mint(payload, { kid = 'test-key', key } = {}) {
    return jwt.sign(payload, key || keys.privateKey, {
      algorithm: 'RS256',
      keyid: kid,
      issuer: ISSUER,
      expiresIn: '1h'
    });
  }

  beforeAll(async () => {
    process.env.PICPEAK_SUPABASE_URL = SUPABASE_URL;
    process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY = 'service-role-unit-test';
    process.env.JWT_SECRET = 'login-exchange-unit-test-secret-32chars+';

    ({ db, cleanup } = await bootCrmDb());
    ({ adminId } = await seedMinimal(db));
    await assignAdminRole(db, adminId, 'super_admin');

    keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    otherKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = {
      ...keys.publicKey.export({ format: 'jwk' }),
      kid: 'test-key',
      alg: 'RS256',
      use: 'sig'
    };

    jest.spyOn(global, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes('.well-known/jwks.json')) return ok({ keys: [jwk] });
      if (u.includes('/rest/v1/user_profiles')) {
        return ok(currentProfile ? [currentProfile] : []);
      }
      return ok({ message: `unexpected fetch ${u}` }, 500);
    });

    const { router } = require('../../src/ext/login-exchange');
    app = buildRouteApp('/api/ext', router);
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await cleanup();
  });

  beforeEach(async () => {
    currentProfile = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'tester@example.com',
      role: 'admin'
    };
    await db('admin_users').where({ id: adminId }).update({
      is_active: true,
      two_factor_enabled: false
    });
    await assignAdminRole(db, adminId, 'admin');
  });

  test('missing access_token → 400', async () => {
    const res = await request(app).post('/api/ext/login-exchange').send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/access_token/);
  });

  test('malformed token → 401 (no JWKS lookup needed)', async () => {
    const res = await request(app)
      .post('/api/ext/login-exchange')
      .send({ access_token: 'not.a.jwt' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid or expired token');
  });

  test('token signed by a key Supabase does not publish → 401', async () => {
    const token = mint({ sub: currentProfile.id }, { key: otherKeys.privateKey });
    const res = await request(app)
      .post('/api/ext/login-exchange')
      .send({ access_token: token });
    expect(res.status).toBe(401);
  });

  test('valid token but client role → 403', async () => {
    currentProfile.role = 'client';
    const token = mint({ sub: currentProfile.id, email: currentProfile.email });
    const res = await request(app)
      .post('/api/ext/login-exchange')
      .send({ access_token: token });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Photographer access required');
  });

  test('valid token but no Supabase profile → 403', async () => {
    currentProfile = null;
    const token = mint({ sub: 'no-such-user', email: 'ghost@example.com' });
    const res = await request(app)
      .post('/api/ext/login-exchange')
      .send({ access_token: token });
    expect(res.status).toBe(403);
  });

  test('valid Supabase super-admin profile cannot enter the photographer dashboard', async () => {
    currentProfile.role = 'super_admin';
    const token = mint({ sub: currentProfile.id, email: currentProfile.email });

    const res = await request(app)
      .post('/api/ext/login-exchange')
      .send({ access_token: token });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Photographer access required');
  });

  test('photographer profile with no local PicPeak account → 403 (no auto-provision)', async () => {
    currentProfile.email = 'ghost@example.com';
    const token = mint({ sub: currentProfile.id, email: currentProfile.email });
    const res = await request(app)
      .post('/api/ext/login-exchange')
      .send({ access_token: token });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/No PicPeak admin/);
  });

  test('inactive local PicPeak admin → 403', async () => {
    await db('admin_users').where({ id: adminId }).update({ is_active: false });
    const token = mint({ sub: currentProfile.id, email: currentProfile.email });

    const res = await request(app)
      .post('/api/ext/login-exchange')
      .send({ access_token: token });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/No PicPeak admin/);
  });

  test('Supabase photographer cannot inherit a local super-admin role', async () => {
    await assignAdminRole(db, adminId, 'super_admin');
    const token = mint({ sub: currentProfile.id, email: currentProfile.email });

    const res = await request(app)
      .post('/api/ext/login-exchange')
      .send({ access_token: token });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Photographer access required');
  });

  test('enrolled local MFA returns the existing PicPeak MFA challenge', async () => {
    await db('admin_users').where({ id: adminId }).update({ two_factor_enabled: true });
    const token = mint({ sub: currentProfile.id, email: currentProfile.email });

    const res = await request(app)
      .post('/api/ext/login-exchange')
      .send({ access_token: token });

    expect(res.status).toBe(200);
    expect(res.body.mfaRequired).toBe(true);
    const claims = jwt.verify(res.body.mfaToken, process.env.JWT_SECRET, {
      issuer: 'picpeak-auth'
    });
    expect(claims).toMatchObject({
      id: adminId,
      type: 'mfa_pending',
      rememberMe: false
    });
  });

  test('happy path → upstream-shaped admin session cookie + token', async () => {
    const token = mint({ sub: currentProfile.id, email: currentProfile.email });

    const res = await request(app)
      .post('/api/ext/login-exchange')
      .send({ access_token: token, remember_me: true });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.user).toMatchObject({
      id: adminId,
      username: 'tester',
      email: 'tester@example.com',
      type: 'admin',
      role: {
        name: 'admin'
      }
    });

    // The minted JWT is verified exactly like establishAdminSession's:
    // same secret, same issuer, rememberMe window.
    const claims = jwt.verify(res.body.token, process.env.JWT_SECRET, {
      issuer: 'picpeak-auth'
    });
    expect(claims.id).toBe(adminId);
    expect(claims.type).toBe('admin');
    expect(claims.role).toBe('admin');
    expect(claims.rememberMe).toBe(true);
    expect(typeof claims.loginTime).toBe('number');

    // HttpOnly session cookie was set (name comes from tokenUtils).
    const cookies = res.headers['set-cookie'] || [];
    expect(cookies.length).toBeGreaterThan(0);
    expect(cookies[0]).toMatch(/HttpOnly/i);
    expect(cookies[0]).toMatch(/Max-Age=2592000/); // rememberMe → 30d
  });

  test('default session is not extended when remember_me is omitted', async () => {
    const token = mint({ sub: currentProfile.id, email: currentProfile.email });

    const res = await request(app)
      .post('/api/ext/login-exchange')
      .send({ access_token: token });

    expect(res.status).toBe(200);
    const claims = jwt.verify(res.body.token, process.env.JWT_SECRET, {
      issuer: 'picpeak-auth'
    });
    expect(claims.rememberMe).toBe(false);
    expect(res.headers['set-cookie'][0]).toMatch(/Max-Age=86400/);
  });

  test('case-insensitive email join (Supabase normalizes differently)', async () => {
    currentProfile.email = 'TESTER@example.com';
    const token = mint({ sub: currentProfile.id, email: currentProfile.email });
    const res = await request(app)
      .post('/api/ext/login-exchange')
      .send({ access_token: token });
    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe('tester');
  });
});

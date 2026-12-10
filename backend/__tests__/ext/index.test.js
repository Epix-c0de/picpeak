const express = require('express');
const request = require('supertest');

describe('extension bridge registration', () => {
  const previous = {};
  const envNames = [
    'PICPEAK_BRIDGE_ENABLED',
    'PICPEAK_BRIDGE_MIRROR_ENABLED',
    'PICPEAK_BRIDGE_ALLOWED_ORIGINS',
    'PICPEAK_SUPABASE_URL',
    'PICPEAK_SUPABASE_SERVICE_ROLE_KEY'
  ];

  beforeEach(() => {
    envNames.forEach((name) => {
      previous[name] = process.env[name];
    });
    process.env.PICPEAK_BRIDGE_ENABLED = 'true';
    process.env.PICPEAK_BRIDGE_MIRROR_ENABLED = 'false';
    process.env.PICPEAK_BRIDGE_ALLOWED_ORIGINS = 'http://localhost:3200';
    delete process.env.PICPEAK_SUPABASE_URL;
    delete process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY;
    jest.resetModules();
  });

  afterEach(() => {
    envNames.forEach((name) => {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    });
    jest.dontMock('../../src/ext/mirror');
    jest.resetModules();
  });

  it('mounts login exchange while keeping the outbound Supabase mirror disabled', async () => {
    const mirrorFactory = jest.fn(() => {
      throw new Error('outbound mirror must not be loaded');
    });
    jest.doMock('../../src/ext/mirror', mirrorFactory);

    const app = express();
    app.use(express.json());
    require('../../src/ext').register(app);

    const response = await request(app)
      .post('/api/ext/login-exchange')
      .set('Origin', 'http://localhost:3200')
      .send({});

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/access_token/);
    expect(mirrorFactory).not.toHaveBeenCalled();
  });
});

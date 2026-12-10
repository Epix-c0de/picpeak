jest.mock('../../src/epix/services/supabase', () => ({
  isAuthConfigured: jest.fn(),
  getAuthUser: jest.fn(),
  select: jest.fn(),
}));

const supabase = require('../../src/epix/services/supabase');
const { requireEpixAuth } = require('../../src/epix/middleware/auth');

const USER_ID = '123e4567-e89b-42d3-a456-426614174000';

function response() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  return res;
}

describe('Epix Supabase authentication', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    supabase.isAuthConfigured.mockReturnValue(true);
    supabase.getAuthUser.mockResolvedValue({
      data: { id: USER_ID, email: 'admin@example.test' },
      error: null,
      status: 200,
    });
    supabase.select.mockResolvedValue({
      data: [{ id: USER_ID, role: 'admin' }],
      error: null,
      status: 200,
    });
  });

  test('rejects requests without a Supabase bearer token', async () => {
    const req = { headers: {} };
    const res = response();
    const next = jest.fn();

    await requireEpixAuth(req, res, next);

    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
    expect(supabase.getAuthUser).not.toHaveBeenCalled();
  });

  test('accepts a verified user only when their server-side profile role is allowed', async () => {
    const req = { headers: { authorization: 'Bearer access-token' } };
    const res = response();
    const next = jest.fn();

    await requireEpixAuth(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.epixAdminId).toBe(USER_ID);
    expect(req.epixUser).toEqual({
      id: USER_ID,
      email: 'admin@example.test',
      role: 'admin',
    });
    expect(supabase.getAuthUser).toHaveBeenCalledWith('access-token');
  });

  test('rejects an authenticated non-admin profile', async () => {
    supabase.select.mockResolvedValue({
      data: [{ id: USER_ID, role: 'client' }],
      error: null,
      status: 200,
    });
    const req = { headers: { authorization: 'Bearer access-token' } };
    const res = response();
    const next = jest.fn();

    await requireEpixAuth(req, res, next);

    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });
});

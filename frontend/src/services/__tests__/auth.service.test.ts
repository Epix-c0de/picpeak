import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../config/api';
import { authService } from '../auth.service';

vi.mock('../../config/api', () => ({
  api: {
    post: vi.fn(),
  },
}));

describe('admin Supabase login exchange', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exchanges the Supabase access token and remember-me choice for a PicPeak session', async () => {
    const response = {
      success: true,
      token: 'picpeak-session-token',
      user: {
        id: 12,
        username: 'photographer',
        email: 'photographer@example.com',
        type: 'admin',
        role: { name: 'admin', displayName: 'Admin' },
      },
    };
    vi.mocked(api.post).mockResolvedValueOnce({ data: response } as never);

    await expect(authService.adminLoginWithSupabase('supabase-access-token', true))
      .resolves.toEqual(response);

    expect(api.post).toHaveBeenCalledWith('/ext/login-exchange', {
      access_token: 'supabase-access-token',
      remember_me: true,
    });
  });
});

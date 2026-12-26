import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { WebhooksController } from './webhooks.controller';
import { deleteSupabaseUser } from '../../common/auth/supabase-admin';

jest.mock('../../common/auth/supabase-admin', () => ({
  deleteSupabaseUser: jest.fn(),
}));

const mockDelete = deleteSupabaseUser as jest.Mock;

function request(body?: object) {
  return {
    rawBody: body ? Buffer.from(JSON.stringify(body)) : undefined,
    body,
  } as any;
}

describe('WebhooksController', () => {
  let controller: WebhooksController;
  let usersService: any;
  const originalSecret = process.env.SUPABASE_WEBHOOK_SECRET;

  beforeEach(() => {
    jest.clearAllMocks();
    mockDelete.mockReset();
    mockDelete.mockResolvedValue(undefined);
    jest.spyOn(console, 'error').mockImplementation(() => {});
    process.env.SUPABASE_WEBHOOK_SECRET = 'hook-secret';
    usersService = { deleteUserByClerkId: jest.fn() };
    controller = new WebhooksController(usersService);
  });

  afterEach(() => {
    process.env.SUPABASE_WEBHOOK_SECRET = originalSecret;
    jest.restoreAllMocks();
  });

  it('rejects a request with no raw body', async () => {
    await expect(controller.handleSupabaseWebhook(request(), undefined, 'hook-secret'))
      .rejects.toThrow(BadRequestException);
  });

  it('rejects a bad webhook secret', async () => {
    await expect(
      controller.handleSupabaseWebhook(request({ type: 'user.created' }), undefined, 'wrong'),
    ).rejects.toThrow(UnauthorizedException);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it.each(['someone@gmail.com', ''])('deletes a non-.edu signup (%p)', async (email) => {
    await expect(
      controller.handleSupabaseWebhook(
        request({ type: 'user.created', record: { id: 'user_123', email } }),
        undefined,
        'hook-secret',
      ),
    ).resolves.toEqual({ success: true, message: 'Deleted non-edu user' });
    expect(mockDelete).toHaveBeenCalledWith('user_123');
  });

  it('fails the non-.edu signup when auth deletion fails', async () => {
    mockDelete.mockRejectedValue(new Error('Supabase admin credentials are not configured'));
    await expect(
      controller.handleSupabaseWebhook(
        request({ type: 'user.created', record: { id: 'user_123', email: 'someone@gmail.com' } }),
        undefined,
        'hook-secret',
      ),
    ).rejects.toThrow('Supabase admin credentials are not configured');
  });

  it('keeps a .edu signup', async () => {
    await expect(
      controller.handleSupabaseWebhook(
        request({ type: 'user.created', record: { id: 'user_123', email: 'student@uni.edu' } }),
        undefined,
        'hook-secret',
      ),
    ).resolves.toEqual({ success: true });
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('anonymizes the local user on user.deleted', async () => {
    await expect(
      controller.handleSupabaseWebhook(
        request({ type: 'user.deleted', record: { id: 'user_123' } }),
        undefined,
        'hook-secret',
      ),
    ).resolves.toEqual({ success: true });
    expect(usersService.deleteUserByClerkId).toHaveBeenCalledWith('user_123');
  });

  it('ignores user.deleted for users that were never synced (P2025)', async () => {
    usersService.deleteUserByClerkId.mockRejectedValue({ code: 'P2025' });
    await expect(
      controller.handleSupabaseWebhook(
        request({ type: 'user.deleted', record: { id: 'user_123' } }),
        undefined,
        'hook-secret',
      ),
    ).resolves.toEqual({ success: true });
  });
});

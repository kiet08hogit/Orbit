import { UsersController } from './users.controller';
import { verifySupabaseAccessToken } from '../../common/auth/supabase-jwt';
import { deleteSupabaseUser } from '../../common/auth/supabase-admin';

jest.mock('../../common/auth/supabase-jwt', () => ({
  verifySupabaseAccessToken: jest.fn(),
}));

jest.mock('../../common/auth/supabase-admin', () => ({
  deleteSupabaseUser: jest.fn(),
}));

const mockVerify = verifySupabaseAccessToken as jest.Mock;
const mockDeleteAuth = deleteSupabaseUser as jest.Mock;

describe('UsersController deleteMe', () => {
  let controller: UsersController;
  let usersService: { deleteUserByClerkId: jest.Mock };
  const req = { headers: { authorization: 'Bearer token' } } as any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockVerify.mockResolvedValue({ sub: 'supabase-uuid' });
    mockDeleteAuth.mockResolvedValue(undefined);
    usersService = { deleteUserByClerkId: jest.fn().mockResolvedValue({ id: 'user-1' }) };
    controller = new UsersController(usersService as any, {} as any);
  });

  it('deletes the Supabase Auth user before anonymizing RDS', async () => {
    const order: string[] = [];
    mockDeleteAuth.mockImplementation(async () => {
      order.push('auth');
    });
    usersService.deleteUserByClerkId.mockImplementation(async () => {
      order.push('rds');
      return { id: 'user-1' };
    });

    await expect(controller.deleteMe(req)).resolves.toEqual({ success: true });
    expect(order).toEqual(['auth', 'rds']);
  });

  it('leaves the RDS row unchanged when Auth delete fails', async () => {
    mockDeleteAuth.mockRejectedValue(new Error('Supabase admin credentials are not configured'));

    await expect(controller.deleteMe(req)).rejects.toThrow('Supabase admin credentials are not configured');
    expect(usersService.deleteUserByClerkId).not.toHaveBeenCalled();
  });

  it('anonymizes RDS after Auth delete reports the user is already gone', async () => {
    mockDeleteAuth.mockResolvedValue(undefined);

    await expect(controller.deleteMe(req)).resolves.toEqual({ success: true });
    expect(usersService.deleteUserByClerkId).toHaveBeenCalledWith('supabase-uuid');
  });
});

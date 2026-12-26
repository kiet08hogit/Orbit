import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { verifySupabaseAccessToken } from '../auth/supabase-jwt';
import { AdminGuard } from './admin.guard';

jest.mock('../auth/supabase-jwt', () => ({
  verifySupabaseAccessToken: jest.fn(),
}));

const mockVerify = verifySupabaseAccessToken as jest.Mock;

function contextFor(headers: Record<string, string>) {
  const request: any = { headers };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

describe('AdminGuard', () => {
  let guard: AdminGuard;
  let prisma: any;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = { user: { findUnique: jest.fn() } };
    guard = new AdminGuard(prisma);
    mockVerify.mockResolvedValue({ sub: 'user_123', email: 'admin@uni.edu' });
  });

  it('rejects unauthenticated requests before checking the role', async () => {
    const { context } = contextFor({});
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('forbids authenticated users without the ADMIN role', async () => {
    prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
    const { context } = contextFor({ authorization: 'Bearer good' });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { clerkUserId: 'user_123' },
      select: { role: true },
    });
  });

  it('forbids users missing from the database', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    const { context } = contextFor({ authorization: 'Bearer good' });
    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('allows admins', async () => {
    prisma.user.findUnique.mockResolvedValue({ role: 'ADMIN', isBanned: false });
    const { context } = contextFor({ authorization: 'Bearer good' });
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });
});

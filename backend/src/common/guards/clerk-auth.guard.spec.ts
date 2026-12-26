import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { verifySupabaseAccessToken } from '../auth/supabase-jwt';
import { ClerkAuthGuard } from './clerk-auth.guard';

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

describe('ClerkAuthGuard', () => {
  let guard: ClerkAuthGuard;
  let prisma: any;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = { user: { findUnique: jest.fn().mockResolvedValue(null) } };
    guard = new ClerkAuthGuard(prisma);
  });

  it('rejects a request with no Authorization header', async () => {
    const { context } = contextFor({});
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    expect(mockVerify).not.toHaveBeenCalled();
  });

  it('rejects a non-Bearer Authorization header', async () => {
    const { context } = contextFor({ authorization: 'Basic abc123' });
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    expect(mockVerify).not.toHaveBeenCalled();
  });

  it('rejects an invalid or expired token', async () => {
    mockVerify.mockRejectedValue(new Error('jwt expired'));
    const { context } = contextFor({ authorization: 'Bearer bad' });
    await expect(guard.canActivate(context)).rejects.toThrow('Invalid or expired token');
  });

  it('does not accept the old "dev-token" backdoor', async () => {
    const previousEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    mockVerify.mockRejectedValue(new Error('invalid jwt'));
    const { context, request } = contextFor({ authorization: 'Bearer dev-token' });

    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    expect(mockVerify).toHaveBeenCalledWith('dev-token');
    expect(request.user).toBeUndefined();
    process.env.NODE_ENV = previousEnv;
  });

  it('forbids users whose primary email is not .edu', async () => {
    mockVerify.mockResolvedValue({ sub: 'user_123', email: 'someone@gmail.com' });
    const { context, request } = contextFor({ authorization: 'Bearer good' });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    expect(request.user).toBeUndefined();
  });

  it('forbids users with no primary email', async () => {
    mockVerify.mockResolvedValue({ sub: 'user_123', email: '' });
    const { context } = contextFor({ authorization: 'Bearer good' });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('allows .edu users and attaches them to the request', async () => {
    mockVerify.mockResolvedValue({ sub: 'user_123', email: 'student@uni.edu' });
    const { context, request } = contextFor({ authorization: 'Bearer good' });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({ clerkUserId: 'user_123', email: 'student@uni.edu' });
  });

  it('forbids a banned user whose access token still verifies', async () => {
    mockVerify.mockResolvedValue({ sub: 'user_123', email: 'student@uni.edu' });
    prisma.user.findUnique.mockResolvedValue({ isBanned: true });
    const { context, request } = contextFor({ authorization: 'Bearer good' });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { clerkUserId: 'user_123' },
      select: { isBanned: true },
    });
    expect(request.user).toBeUndefined();
  });

  it('forbids a deleted account whose original auth subject is still banned', async () => {
    mockVerify.mockResolvedValue({ sub: 'deleted-subject', email: 'student@uni.edu' });
    prisma.user.findUnique.mockResolvedValue({ isBanned: true });
    const { context, request } = contextFor({ authorization: 'Bearer leftover' });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { clerkUserId: 'deleted-subject' },
      select: { isBanned: true },
    });
    expect(request.user).toBeUndefined();
  });
});

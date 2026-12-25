import { ExecutionContext } from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import { verifySupabaseAccessToken } from '../auth/supabase-jwt';
import { WsClerkAuthGuard } from './ws-clerk-auth.guard';

jest.mock('../auth/supabase-jwt', () => ({
  verifySupabaseAccessToken: jest.fn(),
}));

const mockVerify = verifySupabaseAccessToken as jest.Mock;

function contextFor(client: any) {
  return {
    switchToWs: () => ({ getClient: () => client }),
  } as unknown as ExecutionContext;
}

describe('WsClerkAuthGuard', () => {
  let guard: WsClerkAuthGuard;
  let prisma: any;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = { user: { findUnique: jest.fn().mockResolvedValue(null) } };
    guard = new WsClerkAuthGuard(prisma);
  });

  it('allows a .edu handshake and caches the socket user', async () => {
    mockVerify.mockResolvedValue({ sub: 'user_123', email: 'student@uni.edu' });
    const client: any = { handshake: { auth: { token: 'good' } } };

    await expect(guard.canActivate(contextFor(client))).resolves.toBe(true);
    expect(client.user).toEqual({ clerkUserId: 'user_123', email: 'student@uni.edu' });
  });

  it('rejects a banned user on handshake even when the access token still verifies', async () => {
    mockVerify.mockResolvedValue({ sub: 'user_123', email: 'student@uni.edu' });
    prisma.user.findUnique.mockResolvedValue({ isBanned: true });
    const client: any = { handshake: { auth: { token: 'good' } } };

    await expect(guard.canActivate(contextFor(client))).rejects.toThrow(WsException);
    expect(client.user).toBeUndefined();
  });

  it('rejects a cached socket user after the account is banned', async () => {
    prisma.user.findUnique.mockResolvedValue({ isBanned: true });
    const client: any = {
      user: { clerkUserId: 'user_123', email: 'student@uni.edu' },
      handshake: { auth: { token: 'good' } },
    };

    await expect(guard.canActivate(contextFor(client))).rejects.toThrow(WsException);
    expect(mockVerify).not.toHaveBeenCalled();
  });

  it('rejects a deleted account handshake whose original auth subject is still banned', async () => {
    mockVerify.mockResolvedValue({ sub: 'deleted-subject', email: 'student@uni.edu' });
    prisma.user.findUnique.mockResolvedValue({ isBanned: true });
    const client: any = { handshake: { auth: { token: 'leftover' } } };

    await expect(guard.canActivate(contextFor(client))).rejects.toThrow(WsException);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { clerkUserId: 'deleted-subject' },
      select: { isBanned: true },
    });
    expect(client.user).toBeUndefined();
  });
});

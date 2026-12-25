import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import { verifySupabaseAccessToken } from '../auth/supabase-jwt';
import { PrismaService } from '../../database/prisma.service';
import { isBannedUser } from './banned-user';

@Injectable()
export class WsClerkAuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const client = context.switchToWs().getClient();

    if (client.user) {
      if (await isBannedUser(this.prisma, client.user.clerkUserId)) {
        throw new WsException('This account has been banned.');
      }
      return true;
    }

    const token = client.handshake.auth?.token;

    if (!token) {
      throw new WsException('Missing auth token in handshake');
    }

    let verified;
    try {
      verified = await verifySupabaseAccessToken(token);

      if (!verified.email || !verified.email.endsWith('.edu')) {
        throw new WsException('Only .edu emails are allowed.');
      }
    } catch (error: any) {
      if (error instanceof WsException) {
        throw error;
      }
      console.error('WS Auth failed:', error.message || error);
      throw new WsException('Invalid or expired token');
    }

    if (await isBannedUser(this.prisma, verified.sub)) {
      throw new WsException('This account has been banned.');
    }

    client.user = {
      clerkUserId: verified.sub,
      email: verified.email,
    };

    return true;
  }
}

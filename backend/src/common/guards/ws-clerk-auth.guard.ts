import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import { verifySupabaseAccessToken } from '../auth/supabase-jwt';

@Injectable()
export class WsClerkAuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const client = context.switchToWs().getClient();

    if (client.user) {
      return true;
    }

    const token = client.handshake.auth?.token;

    if (!token) {
      throw new WsException('Missing auth token in handshake');
    }

    try {
      const verified = await verifySupabaseAccessToken(token);

      if (!verified.email || !verified.email.endsWith('.edu')) {
        throw new WsException('Only .edu emails are allowed.');
      }

      client.user = {
        clerkUserId: verified.sub,
        email: verified.email,
      };

      return true;
    } catch (error: any) {
      if (error instanceof WsException) {
        throw error;
      }
      console.error('WS Auth failed:', error.message || error);
      throw new WsException('Invalid or expired token');
    }
  }
}

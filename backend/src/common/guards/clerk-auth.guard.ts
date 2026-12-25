import { CanActivate, ExecutionContext, Injectable, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { verifySupabaseAccessToken } from '../auth/supabase-jwt';

@Injectable()
export class ClerkAuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing token');
    }

    const token = authHeader.split(' ')[1];

    try {
      const verified = await verifySupabaseAccessToken(token);

      if (!verified.email || !verified.email.endsWith('.edu')) {
        throw new ForbiddenException('Only .edu emails are allowed on Orbit.');
      }

      request.user = {
        clerkUserId: verified.sub,
        email: verified.email,
      };

      return true;
    } catch (error: any) {
      if (error.getStatus) {
        throw error;
      }
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}

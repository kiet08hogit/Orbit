import { CanActivate, ExecutionContext, Injectable, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { verifySupabaseAccessToken } from '../auth/supabase-jwt';
import { PrismaService } from '../../database/prisma.service';
import { isBannedUser } from './banned-user';

@Injectable()
export class ClerkAuthGuard implements CanActivate {
  constructor(protected readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing token');
    }

    const token = authHeader.split(' ')[1];
    let verified;

    try {
      verified = await verifySupabaseAccessToken(token);

      if (!verified.email || !verified.email.endsWith('.edu')) {
        throw new ForbiddenException('Only .edu emails are allowed on Orbit.');
      }
    } catch (error: any) {
      if (error.getStatus) {
        throw error;
      }
      throw new UnauthorizedException('Invalid or expired token');
    }

    if (await isBannedUser(this.prisma, verified.sub)) {
      throw new ForbiddenException('This account has been banned.');
    }

    request.user = {
      clerkUserId: verified.sub,
      email: verified.email,
    };

    return true;
  }
}

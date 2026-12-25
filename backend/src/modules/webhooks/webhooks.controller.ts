import { Controller, Post, Req, Headers, BadRequestException, UnauthorizedException, RawBodyRequest } from '@nestjs/common';
import { Request } from 'express';
import { UsersService } from '../users/users.service';
import { deleteSupabaseUser } from '../../common/auth/supabase-admin';

@Controller('webhooks')
export class WebhooksController {
    constructor(private readonly usersService: UsersService) {}

    @Post('supabase')
    async handleSupabaseWebhook(
        @Req() req: RawBodyRequest<Request>,
        @Headers('authorization') authorization?: string,
        @Headers('x-orbit-webhook-secret') webhookSecret?: string,
    ) {
        const expected = process.env.SUPABASE_WEBHOOK_SECRET || '';
        const provided = webhookSecret || (authorization?.startsWith('Bearer ') ? authorization.slice(7) : '');
        if (!expected || provided !== expected) {
            throw new UnauthorizedException('Invalid webhook secret');
        }

        const payload = req.rawBody?.toString('utf8') || (req.body ? JSON.stringify(req.body) : '');
        if (!payload) {
            throw new BadRequestException('Missing raw body');
        }

        let event: any;
        try {
            event = JSON.parse(payload);
        } catch {
            throw new BadRequestException('Invalid webhook payload');
        }

        const type = event.type || event.event || '';
        const user = event.record || event.user || event.data || {};
        const id = user.id || user.user_id;
        const email = user.email || user.email_address || '';

        if ((type === 'user.created' || type === 'INSERT' || type === 'signup') && id) {
            if (!email || !String(email).toLowerCase().endsWith('.edu')) {
                try {
                    await deleteSupabaseUser(id);
                } catch (err) {
                    console.error(`[Webhook] Failed to delete non-edu user: ${id}`, err);
                }
                return { success: true, message: 'Deleted non-edu user' };
            }
        }

        if ((type === 'user.deleted' || type === 'DELETE') && id) {
            try {
                await this.usersService.deleteUserByClerkId(id);
            } catch (err: any) {
                if (err.code !== 'P2025') {
                    throw err;
                }
            }
        }

        return { success: true };
    }
}

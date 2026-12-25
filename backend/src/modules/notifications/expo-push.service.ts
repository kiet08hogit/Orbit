import { Injectable } from '@nestjs/common';
import { PushTokenStore } from './push-token.store';

type ExpoPushTicket = {
    status?: string;
    details?: { error?: string };
};

@Injectable()
export class ExpoPushService {
    constructor(private readonly tokens: PushTokenStore) {}

    async sendToUser(
        userId: string,
        payload: {
            title: string;
            body?: string;
            badge: number;
            data: Record<string, unknown>;
        },
    ) {
        try {
            const tokens = await this.tokens.list(userId);
            if (tokens.length === 0) return;

            const messages = tokens.map((to) => ({
                to,
                sound: 'default',
                title: payload.title,
                body: payload.body ?? '',
                badge: payload.badge,
                data: payload.data,
            }));

            const response = await fetch('https://exp.host/--/api/v2/push/send', {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(messages),
            });
            if (!response.ok) return;

            const body = await response.json() as { data?: ExpoPushTicket[] };
            const tickets = Array.isArray(body.data) ? body.data : [];
            await Promise.all(tickets.map(async (ticket, index) => {
                if (ticket?.details?.error === 'DeviceNotRegistered' && tokens[index]) {
                    await this.tokens.removeToken(tokens[index]);
                }
            }));
        } catch (error) {
            console.error('Expo push send failed:', error);
        }
    }
}

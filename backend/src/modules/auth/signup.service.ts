import {
    BadRequestException,
    ConflictException,
    Injectable,
    OnModuleDestroy,
    ServiceUnavailableException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import Redis from 'ioredis';
import { PrismaService } from '../../database/prisma.service';
import { readRedisSettings, redisUrl } from '../../common/config/redis';
import { sendOrbitEmail } from '../../common/mail/send-orbit-email';
import { createConfirmedSupabaseUser, createSupabaseAdmin } from '../../common/auth/supabase-admin';

const CODE_TTL_SECONDS = 15 * 60;
const MAX_ATTEMPTS = 5;

@Injectable()
export class SignupService implements OnModuleDestroy {
    private readonly redis = new Redis(redisUrl(readRedisSettings(process.env)));

    constructor(private readonly prisma: PrismaService) {}

    async onModuleDestroy() {
        await this.redis.quit();
    }

    async sendCode(rawEmail: string) {
        const email = normalizeEmail(rawEmail);
        assertEduEmail(email);
        assertSignupConfigured();
        await this.assertEmailAvailable(email);

        const code = crypto.randomInt(100000, 1000000).toString();
        await this.redis.set(codeKey(email), hashCode(email, code), 'EX', CODE_TTL_SECONDS);
        await this.redis.del(attemptKey(email));

        try {
            await sendOrbitEmail({
                to: email,
                subject: 'Your Orbit verification code',
                html: `
                    <h2>Welcome to Orbit!</h2>
                    <p>Your verification code is: <strong>${code}</strong></p>
                    <p>This code will expire in 15 minutes.</p>
                `,
                text: `Your Orbit verification code is ${code}. This code will expire in 15 minutes.`,
            });
        } catch (error) {
            await this.redis.del(codeKey(email));
            const message = error instanceof Error ? error.message : 'Failed to send verification email.';
            throw new BadRequestException(
                message.includes('verified domain')
                    ? 'Verification email must be sent from a verified domain.'
                    : 'Failed to send verification email. Please ensure your email is correct and try again.',
            );
        }

        return { message: 'Verification code sent!' };
    }

    async verifyAndCreate(rawEmail: string, password: string, code: string) {
        const email = normalizeEmail(rawEmail);
        assertEduEmail(email);
        assertSignupConfigured();
        if (!/^\d{6}$/.test(code)) {
            throw new BadRequestException('Code must be exactly 6 digits.');
        }
        if (!password || password.length < 8) {
            throw new BadRequestException('Password must be at least 8 characters.');
        }

        await this.assertEmailAvailable(email);

        const stored = await this.redis.get(codeKey(email));
        if (!stored) {
            throw new BadRequestException('Invalid or expired verification code.');
        }

        const attempts = await this.redis.incr(attemptKey(email));
        if (attempts === 1) {
            await this.redis.expire(attemptKey(email), CODE_TTL_SECONDS);
        }
        if (attempts > MAX_ATTEMPTS) {
            await this.redis.del(codeKey(email));
            throw new BadRequestException('Invalid or expired verification code.');
        }

        const expected = Buffer.from(stored);
        const actual = Buffer.from(hashCode(email, code));
        if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
            throw new BadRequestException('Invalid or expired verification code.');
        }

        try {
            await createConfirmedSupabaseUser(email, password);
        } catch (error) {
            if (error instanceof ServiceUnavailableException || error instanceof ConflictException) {
                throw error;
            }
            const message = error instanceof Error ? error.message : '';
            if (/already|registered|exists/i.test(message)) {
                throw new ConflictException('An account with this email already exists.');
            }
            if (/not configured/i.test(message)) {
                throw new ServiceUnavailableException('Signup is not configured.');
            }
            throw new BadRequestException('Could not create the account. Try again.');
        }

        await this.redis.del(codeKey(email), attemptKey(email));
        return { created: true };
    }

    private async assertEmailAvailable(email: string) {
        const existing = await this.prisma.user.findUnique({ where: { email } });
        if (existing) {
            throw new ConflictException('This email is already associated with an existing Orbit account.');
        }
    }
}

function normalizeEmail(email: string) {
    return email.trim().toLowerCase();
}

function assertEduEmail(email: string) {
    if (!email.endsWith('.edu')) {
        throw new BadRequestException('Orbit is for students. Use your .edu email.');
    }
}

function codeKey(email: string) {
    return `signup:code:${email}`;
}

function attemptKey(email: string) {
    return `signup:attempts:${email}`;
}

function assertSignupConfigured() {
    if (!createSupabaseAdmin()) {
        throw new ServiceUnavailableException('Signup is not configured.');
    }
}

function hashCode(email: string, code: string) {
    const pepper = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!pepper) {
        throw new ServiceUnavailableException('Signup is not configured.');
    }
    return crypto.createHmac('sha256', pepper).update(`${email}:${code}`).digest('hex');
}

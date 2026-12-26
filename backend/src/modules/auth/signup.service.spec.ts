import { BadRequestException, ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SignupService } from './signup.service';
import { PrismaService } from '../../database/prisma.service';
import { sendOrbitEmail } from '../../common/mail/send-orbit-email';
import { createConfirmedSupabaseUser, createSupabaseAdmin } from '../../common/auth/supabase-admin';

const store = new Map<string, string>();

jest.mock('ioredis', () => jest.fn().mockImplementation(() => ({
    set: jest.fn(async (key: string, value: string) => {
        store.set(key, value);
        return 'OK';
    }),
    get: jest.fn(async (key: string) => store.get(key) ?? null),
    del: jest.fn(async (...keys: string[]) => {
        keys.forEach((key) => store.delete(key));
        return keys.length;
    }),
    incr: jest.fn(async (key: string) => {
        const next = Number(store.get(key) || 0) + 1;
        store.set(key, String(next));
        return next;
    }),
    expire: jest.fn(async () => 1),
    quit: jest.fn(async () => 'OK'),
})));

jest.mock('../../common/mail/send-orbit-email', () => ({
    sendOrbitEmail: jest.fn(),
}));

jest.mock('../../common/auth/supabase-admin', () => ({
    createSupabaseAdmin: jest.fn(),
    createConfirmedSupabaseUser: jest.fn(),
}));

const mockSend = sendOrbitEmail as jest.Mock;
const mockCreateUser = createConfirmedSupabaseUser as jest.Mock;
const mockAdmin = createSupabaseAdmin as jest.Mock;

describe('SignupService', () => {
    let service: SignupService;
    let prisma: { user: { findUnique: jest.Mock } };

    beforeEach(async () => {
        store.clear();
        mockSend.mockReset();
        mockCreateUser.mockReset();
        mockAdmin.mockReset();
        mockAdmin.mockReturnValue({});
        mockSend.mockResolvedValue(undefined);
        mockCreateUser.mockResolvedValue({ id: 'user-1' });
        process.env.SUPABASE_SECRET_KEY = 'secret';
        prisma = { user: { findUnique: jest.fn().mockResolvedValue(null) } };

        const module = await Test.createTestingModule({
            providers: [
                SignupService,
                { provide: PrismaService, useValue: prisma },
            ],
        }).compile();
        service = module.get(SignupService);
    });

    afterEach(async () => {
        await service.onModuleDestroy();
    });

    it('refuses a non-.edu signup email', async () => {
        await expect(service.sendCode('alex@gmail.com')).rejects.toThrow(BadRequestException);
        expect(mockSend).not.toHaveBeenCalled();
    });

    it('refuses signup when the Supabase secret is missing', async () => {
        mockAdmin.mockReturnValue(null);

        await expect(service.sendCode('alex@uic.edu')).rejects.toThrow(ServiceUnavailableException);
        expect(mockSend).not.toHaveBeenCalled();
    });

    it('refuses a reused Orbit email', async () => {
        prisma.user.findUnique.mockResolvedValue({ id: 'user-1', email: 'alex@uic.edu' });

        await expect(service.sendCode('Alex@UIC.edu')).rejects.toThrow(ConflictException);
        expect(mockSend).not.toHaveBeenCalled();
    });

    it('emails a 6-digit code and stores only its hash', async () => {
        await expect(service.sendCode('Alex@UIC.edu')).resolves.toEqual({ message: 'Verification code sent!' });

        const mailed = mockSend.mock.calls[0][0];
        const code = mailed.html.match(/(\d{6})/)?.[1];
        expect(code).toMatch(/^\d{6}$/);
        expect(mailed.to).toBe('alex@uic.edu');
        expect(store.get('signup:code:alex@uic.edu')).toBeDefined();
        expect(store.get('signup:code:alex@uic.edu')).not.toContain(code);
    });

    it('deletes the stored code when the email fails to send', async () => {
        mockSend.mockRejectedValue(new Error('Failed to send verification email.'));

        await expect(service.sendCode('alex@uic.edu')).rejects.toThrow(BadRequestException);
        expect(store.has('signup:code:alex@uic.edu')).toBe(false);
    });

    it('creates a confirmed account only after the emailed code matches', async () => {
        await service.sendCode('alex@uic.edu');
        const code = mockSend.mock.calls[0][0].html.match(/(\d{6})/)?.[1] as string;

        await expect(service.verifyAndCreate('alex@uic.edu', 'password1', code)).resolves.toEqual({ created: true });
        expect(mockCreateUser).toHaveBeenCalledWith('alex@uic.edu', 'password1');
        expect(store.has('signup:code:alex@uic.edu')).toBe(false);
    });

    it('does not create an account for a wrong code', async () => {
        await service.sendCode('alex@uic.edu');

        await expect(service.verifyAndCreate('alex@uic.edu', 'password1', '000000')).rejects.toThrow(BadRequestException);
        expect(mockCreateUser).not.toHaveBeenCalled();
    });
});

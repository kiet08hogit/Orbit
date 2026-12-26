import { sendOrbitEmail } from './send-orbit-email';

const resendSend = jest.fn();
const fetchMock = jest.fn();

jest.mock('resend', () => ({
    Resend: jest.fn().mockImplementation(() => ({
        emails: { send: resendSend },
    })),
}));

describe('sendOrbitEmail', () => {
    const message = {
        to: 'alex@uic.edu',
        subject: 'Your Orbit code',
        html: '<p>123456</p>',
        text: '123456',
    };
    const originalFetch = global.fetch;

    beforeEach(() => {
        resendSend.mockReset();
        fetchMock.mockReset();
        global.fetch = fetchMock as unknown as typeof fetch;
        delete process.env.BREVO_API_KEY;
        delete process.env.BREVO_FROM;
        process.env.RESEND_API_KEY = 're_test';
        process.env.RESEND_FROM = 'Orbit <verify@orbit.example.edu>';
        fetchMock.mockResolvedValue({
            ok: true,
            json: async () => ({ messageId: 'brevo-1' }),
        });
        resendSend.mockResolvedValue({ data: { id: 'email-1' }, error: null });
    });

    afterAll(() => {
        global.fetch = originalFetch;
    });

    it('sends through Brevo when a Brevo key and verified from address are set', async () => {
        process.env.BREVO_API_KEY = 'xkeysib_test';
        process.env.BREVO_FROM = 'Orbit <verify@orbit.example.edu>';

        await sendOrbitEmail(message);

        expect(fetchMock).toHaveBeenCalledWith(
            'https://api.brevo.com/v3/smtp/email',
            expect.objectContaining({
                method: 'POST',
                headers: expect.objectContaining({
                    'api-key': 'xkeysib_test',
                }),
            }),
        );
        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(expect.objectContaining({
            sender: { name: 'Orbit', email: 'verify@orbit.example.edu' },
            to: [{ email: 'alex@uic.edu' }],
            subject: 'Your Orbit code',
        }));
        expect(resendSend).not.toHaveBeenCalled();
    });

    it('falls back to Resend when Brevo is not configured', async () => {
        await sendOrbitEmail(message);

        expect(resendSend).toHaveBeenCalledWith(expect.objectContaining({
            to: 'alex@uic.edu',
            from: 'Orbit <verify@orbit.example.edu>',
        }));
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('falls back to Resend when Brevo fails', async () => {
        process.env.BREVO_API_KEY = 'xkeysib_test';
        process.env.BREVO_FROM = 'Orbit <verify@orbit.example.edu>';
        fetchMock.mockResolvedValue({
            ok: false,
            json: async () => ({ message: 'Domain not verified' }),
        });

        await sendOrbitEmail(message);

        expect(resendSend).toHaveBeenCalledWith(expect.objectContaining({
            to: 'alex@uic.edu',
            from: 'Orbit <verify@orbit.example.edu>',
        }));
    });

    it('treats a Brevo error as a failed send when Resend is not configured', async () => {
        process.env.BREVO_API_KEY = 'xkeysib_test';
        process.env.BREVO_FROM = 'Orbit <verify@orbit.example.edu>';
        delete process.env.RESEND_API_KEY;
        delete process.env.RESEND_FROM;
        fetchMock.mockResolvedValue({
            ok: false,
            json: async () => ({ message: 'Domain not verified' }),
        });

        await expect(sendOrbitEmail(message)).rejects.toThrow('Domain not verified');
        expect(resendSend).not.toHaveBeenCalled();
    });

    it('refuses the Resend test domain', async () => {
        process.env.RESEND_FROM = 'Orbit <onboarding@resend.dev>';

        await expect(sendOrbitEmail(message)).rejects.toThrow('verified domain');
        expect(resendSend).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

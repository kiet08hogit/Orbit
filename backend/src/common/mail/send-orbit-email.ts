import { Resend } from 'resend';

export type OrbitEmail = {
    to: string;
    subject: string;
    html: string;
    text: string;
};

function verifiedFrom(value: string | undefined) {
    const from = value?.trim();
    if (!from || from.includes('resend.dev')) {
        return '';
    }
    return from;
}

function parseFrom(from: string) {
    const match = from.match(/^(.*)<([^>]+)>$/);
    if (!match) {
        return { email: from.trim() };
    }
    const name = match[1].trim().replace(/^"|"$/g, '');
    return name ? { name, email: match[2].trim() } : { email: match[2].trim() };
}

async function sendWithBrevo(apiKey: string, from: string, message: OrbitEmail) {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
            'api-key': apiKey,
            accept: 'application/json',
            'content-type': 'application/json',
        },
        body: JSON.stringify({
            sender: parseFrom(from),
            to: [{ email: message.to }],
            subject: message.subject,
            htmlContent: message.html,
            textContent: message.text,
        }),
    });
    if (!response.ok) {
        const body = await response.json().catch(() => ({} as { message?: string }));
        throw new Error(body.message || 'Failed to send verification email.');
    }
}

async function sendWithResend(apiKey: string, from: string, message: OrbitEmail) {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
        from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
    });
    if (error) {
        throw new Error(error.message || 'Failed to send verification email.');
    }
}

export async function sendOrbitEmail(message: OrbitEmail) {
    const brevoKey = process.env.BREVO_API_KEY?.trim();
    const brevoFrom = verifiedFrom(process.env.BREVO_FROM || process.env.RESEND_FROM);
    const resendKey = process.env.RESEND_API_KEY?.trim();
    const resendFrom = verifiedFrom(process.env.RESEND_FROM);

    let lastError: Error | undefined;
    if (brevoKey && brevoFrom) {
        try {
            await sendWithBrevo(brevoKey, brevoFrom, message);
            return;
        } catch (error) {
            lastError = error instanceof Error ? error : new Error('Failed to send verification email.');
        }
    }

    if (resendKey && resendFrom) {
        await sendWithResend(resendKey, resendFrom, message);
        return;
    }

    if (lastError) {
        throw lastError;
    }
    throw new Error('Verification email must be sent from a verified domain.');
}

import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';

export type SupabaseAuthUser = {
    sub: string;
    email: string;
};

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function supabaseUrl() {
    return (process.env.SUPABASE_URL || '').replace(/\/$/, '');
}

function getJwks() {
    const url = supabaseUrl();
    if (!url) {
        throw new Error('SUPABASE_URL is not set');
    }
    if (!jwks) {
        jwks = createRemoteJWKSet(new URL(`${url}/auth/v1/.well-known/jwks.json`));
    }
    return jwks;
}

function emailFromPayload(payload: JWTPayload) {
    return typeof payload.email === 'string' ? payload.email : '';
}

async function fetchUserEmail(token: string) {
    const url = supabaseUrl();
    const apiKey =
        process.env.SUPABASE_PUBLISHABLE_KEY ||
        process.env.SUPABASE_SECRET_KEY ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        '';
    if (!url || !apiKey) {
        return '';
    }

    const response = await fetch(`${url}/auth/v1/user`, {
        headers: {
            apikey: apiKey,
            Authorization: `Bearer ${token}`,
        },
    });
    if (!response.ok) {
        return '';
    }
    const body = (await response.json()) as { email?: string };
    return body.email || '';
}

export async function verifySupabaseAccessToken(token: string): Promise<SupabaseAuthUser> {
    let payload: JWTPayload | null = null;

    try {
        const verified = await jwtVerify(token, getJwks(), {
            issuer: `${supabaseUrl()}/auth/v1`,
        });
        payload = verified.payload;
    } catch {
        const email = await fetchUserEmail(token);
        if (!email) {
            throw new Error('Invalid or expired token');
        }
        const decoded = JSON.parse(Buffer.from(token.split('.')[1] || '', 'base64url').toString('utf8')) as {
            sub?: string;
        };
        if (!decoded.sub) {
            throw new Error('Invalid or expired token');
        }
        return { sub: decoded.sub, email };
    }

    const sub = typeof payload.sub === 'string' ? payload.sub : '';
    if (!sub) {
        throw new Error('Invalid or expired token');
    }

    const email = emailFromPayload(payload) || (await fetchUserEmail(token));
    return { sub, email };
}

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

export async function verifySupabaseAccessToken(token: string): Promise<SupabaseAuthUser> {
    const verified = await jwtVerify(token, getJwks(), {
        issuer: `${supabaseUrl()}/auth/v1`,
    });
    const payload = verified.payload;

    const sub = typeof payload.sub === 'string' ? payload.sub : '';
    if (!sub) {
        throw new Error('Invalid or expired token');
    }

    return { sub, email: emailFromPayload(payload) };
}

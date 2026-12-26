import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function supabaseSecretKey() {
    return process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}

export function createSupabaseAdmin(): SupabaseClient | null {
    const url = process.env.SUPABASE_URL;
    const secretKey = supabaseSecretKey();
    if (!url || !secretKey) {
        return null;
    }

    return createClient(url, secretKey, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
        },
    });
}

function requireSupabaseAdmin(): SupabaseClient {
    const admin = createSupabaseAdmin();
    if (!admin) {
        throw new Error('Supabase admin credentials are not configured');
    }
    return admin;
}

function isAlreadyDeletedAuthUser(error: { code?: string; status?: number } | null) {
    return error?.code === 'user_not_found' || error?.status === 404;
}

export async function deleteSupabaseUser(userId: string) {
    const admin = requireSupabaseAdmin();
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error && !isAlreadyDeletedAuthUser(error)) {
        throw error;
    }
}

export async function createConfirmedSupabaseUser(email: string, password: string) {
    const admin = requireSupabaseAdmin();
    const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
    });
    if (error) {
        throw error;
    }
    return data.user;
}

export async function setSupabaseUserBan(userId: string, isBanned: boolean) {
    const admin = requireSupabaseAdmin();
    const { error } = await admin.auth.admin.updateUserById(userId, {
        ban_duration: isBanned ? '876000h' : 'none',
    });
    if (error) {
        throw error;
    }
}

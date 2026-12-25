import { deleteSupabaseUser, setSupabaseUserBan } from './supabase-admin';

describe('supabase admin helpers', () => {
  const originalUrl = process.env.SUPABASE_URL;
  const originalSecret = process.env.SUPABASE_SECRET_KEY;
  const originalServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;

  afterEach(() => {
    process.env.SUPABASE_URL = originalUrl;
    process.env.SUPABASE_SECRET_KEY = originalSecret;
    process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRole;
  });

  it('refuses to delete an auth user when the secret key is missing', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    delete process.env.SUPABASE_SECRET_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    await expect(deleteSupabaseUser('user-1')).rejects.toThrow('Supabase admin credentials are not configured');
  });

  it('refuses to ban an auth user when the secret key is missing', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    delete process.env.SUPABASE_SECRET_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    await expect(setSupabaseUserBan('user-1', true)).rejects.toThrow('Supabase admin credentials are not configured');
  });
});

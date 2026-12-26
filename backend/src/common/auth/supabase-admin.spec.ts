import { createConfirmedSupabaseUser, deleteSupabaseUser, setSupabaseUserBan } from './supabase-admin';

const deleteUser = jest.fn();
const createUser = jest.fn();

jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { admin: { deleteUser, createUser, updateUserById: jest.fn() } },
  }),
}));

describe('supabase admin helpers', () => {
  const originalUrl = process.env.SUPABASE_URL;
  const originalSecret = process.env.SUPABASE_SECRET_KEY;
  const originalServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;

  afterEach(() => {
    process.env.SUPABASE_URL = originalUrl;
    process.env.SUPABASE_SECRET_KEY = originalSecret;
    process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRole;
    deleteUser.mockReset();
    createUser.mockReset();
  });

  it('creates a confirmed auth user', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SECRET_KEY = 'secret';
    createUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });

    await expect(createConfirmedSupabaseUser('alex@uic.edu', 'password1')).resolves.toEqual({ id: 'user-1' });
    expect(createUser).toHaveBeenCalledWith({
      email: 'alex@uic.edu',
      password: 'password1',
      email_confirm: true,
    });
  });

  it('refuses to create an auth user when the secret key is missing', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    delete process.env.SUPABASE_SECRET_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    await expect(createConfirmedSupabaseUser('alex@uic.edu', 'password1')).rejects.toThrow('Supabase admin credentials are not configured');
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

  it('treats an already-deleted auth user as a successful delete', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SECRET_KEY = 'secret';
    deleteUser.mockResolvedValue({ data: { user: null }, error: { code: 'user_not_found', status: 403 } });

    await expect(deleteSupabaseUser('user-1')).resolves.toBeUndefined();
  });

  it('treats a missing auth user 404 as a successful delete', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SECRET_KEY = 'secret';
    deleteUser.mockResolvedValue({ data: { user: null }, error: { status: 404, message: 'User not found' } });

    await expect(deleteSupabaseUser('user-1')).resolves.toBeUndefined();
  });

  it('still fails auth delete for other admin errors', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SECRET_KEY = 'secret';
    const error = { code: 'not_admin', status: 403, message: 'User not allowed' };
    deleteUser.mockResolvedValue({ data: { user: null }, error });

    await expect(deleteSupabaseUser('user-1')).rejects.toEqual(error);
  });
});

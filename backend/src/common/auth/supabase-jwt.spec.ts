import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http';
import { AddressInfo } from 'net';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';

describe('verifySupabaseAccessToken', () => {
  let server: Server;
  let supabaseUrl: string;
  let privateKey: CryptoKey;
  let otherPrivateKey: CryptoKey;
  let authUserHits: number;
  let verifySupabaseAccessToken: (token: string) => Promise<{ sub: string; email: string }>;
  const originalUrl = process.env.SUPABASE_URL;
  const originalPublishable = process.env.SUPABASE_PUBLISHABLE_KEY;

  beforeAll(async () => {
    const keys = await generateKeyPair('ES256');
    const otherKeys = await generateKeyPair('ES256');
    privateKey = keys.privateKey;
    otherPrivateKey = otherKeys.privateKey;
    const publicJwk = await exportJWK(keys.publicKey);
    publicJwk.kid = 'test-key';
    publicJwk.alg = 'ES256';
    publicJwk.use = 'sig';

    server = createServer((req: IncomingMessage, res: ServerResponse) => {
      if (req.url === '/auth/v1/.well-known/jwks.json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ keys: [publicJwk] }));
        return;
      }
      if (req.url === '/auth/v1/user') {
        authUserHits += 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ email: 'student@uni.edu' }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    supabaseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    process.env.SUPABASE_URL = originalUrl;
    process.env.SUPABASE_PUBLISHABLE_KEY = originalPublishable;
  });

  beforeEach(async () => {
    authUserHits = 0;
    process.env.SUPABASE_URL = supabaseUrl;
    process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
    jest.resetModules();
    ({ verifySupabaseAccessToken } = await import('./supabase-jwt'));
  });

  async function signToken(options: {
    key?: CryptoKey;
    sub?: string;
    email?: string;
    issuer?: string;
  }) {
    const token = new SignJWT(options.email ? { email: options.email } : {})
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key' })
      .setIssuedAt()
      .setExpirationTime('2h')
      .setIssuer(options.issuer ?? `${supabaseUrl}/auth/v1`);
    if (options.sub) {
      token.setSubject(options.sub);
    }
    return token.sign(options.key ?? privateKey);
  }

  it('returns the verified subject and email from a JWKS-signed token', async () => {
    const token = await signToken({ sub: 'supabase-uuid', email: 'student@uni.edu' });

    await expect(verifySupabaseAccessToken(token)).resolves.toEqual({
      sub: 'supabase-uuid',
      email: 'student@uni.edu',
    });
    expect(authUserHits).toBe(0);
  });

  it('rejects a token that fails JWKS verification even when Auth user lookup would succeed', async () => {
    const token = await signToken({
      key: otherPrivateKey,
      sub: 'forged-uuid',
      email: 'student@uni.edu',
    });

    await expect(verifySupabaseAccessToken(token)).rejects.toThrow();
    expect(authUserHits).toBe(0);
  });

  it('does not fill a missing JWT email from the Auth user API', async () => {
    const token = await signToken({ sub: 'supabase-uuid' });

    await expect(verifySupabaseAccessToken(token)).resolves.toEqual({
      sub: 'supabase-uuid',
      email: '',
    });
    expect(authUserHits).toBe(0);
  });
});

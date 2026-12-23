import { execFileSync, spawnSync } from 'child_process';
import * as path from 'path';
import { Client } from 'pg';

const BACKEND_ROOT = path.join(__dirname, '../..');
const TEST_DB = 'orbit_backend_fixes_migrate_test';
const LOCAL_ADMIN_URL = 'postgresql://hokiet.nguyen@127.0.0.1:5432/postgres';

function withDatabase(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

function assertLocalAdminHost(url: string) {
  const hostname = new URL(url).hostname.replace(/^\[|\]$/g, '');
  if (hostname !== 'localhost' && hostname !== '127.0.0.1' && hostname !== '::1') {
    throw new Error(`MIGRATE_TEST_ADMIN_URL must point at a local Postgres host, got ${hostname}`);
  }
}

function resolveMigrateUrls(): { adminUrl: string; testUrl: string } {
  // Never derive this from DATABASE_URL. Local .env points at shared RDS,
  // and some shells export a dummy localhost URL that must not be migrated.
  const adminUrl = process.env.MIGRATE_TEST_ADMIN_URL?.trim() || LOCAL_ADMIN_URL;
  assertLocalAdminHost(adminUrl);
  return {
    adminUrl: withDatabase(adminUrl, 'postgres'),
    testUrl: withDatabase(adminUrl, TEST_DB),
  };
}

const { adminUrl: ADMIN_URL, testUrl: TEST_URL } = resolveMigrateUrls();

const SCHEMA_TABLES = [
  'User',
  'Listing',
  'ListingImage',
  'Post',
  'PostLike',
  'PostComment',
  'Interaction',
  'Conversation',
  'ConversationMember',
  'Message',
  'Transaction',
  'Report',
  'ListingView',
  'Review',
  'VerificationCode',
  'Notification',
  'Offer',
];

async function withClient<T>(url: string, fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

describe('schema migrations', () => {
  beforeAll(async () => {
    await withClient(ADMIN_URL, async (admin) => {
      await admin.query(`DROP DATABASE IF EXISTS "${TEST_DB}"`);
      await admin.query(`CREATE DATABASE "${TEST_DB}"`);
    });

    execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
      cwd: BACKEND_ROOT,
      env: { ...process.env, DATABASE_URL: TEST_URL },
      stdio: 'pipe',
    });
  }, 60000);

  afterAll(async () => {
    await withClient(ADMIN_URL, async (admin) => {
      await admin.query(`DROP DATABASE IF EXISTS "${TEST_DB}"`);
    });
  });

  it('creates every Prisma model table from migrations alone', async () => {
    const tables = await withClient(TEST_URL, async (client) => {
      const { rows } = await client.query<{ tablename: string }>(
        `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
      );
      return rows.map((row) => row.tablename);
    });

    for (const table of SCHEMA_TABLES) {
      expect(tables).toContain(table);
    }
  });

  it('includes columns the current schema added after the first migrations', async () => {
    const columns = await withClient(TEST_URL, async (client) => {
      const { rows } = await client.query<{ table_name: string; column_name: string }>(
        `SELECT table_name, column_name
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND (
             (table_name = 'User' AND column_name IN ('isEduVerified', 'university', 'role'))
             OR (table_name = 'Listing' AND column_name IN ('embedding', 'brand', 'acceptsDirectPayment'))
             OR (table_name = 'Offer' AND column_name = 'price')
             OR (table_name = 'Transaction' AND column_name = 'meetupCode')
           )`,
      );
      return rows.map((row) => `${row.table_name}.${row.column_name}`);
    });

    expect(columns).toEqual(
      expect.arrayContaining([
        'User.isEduVerified',
        'User.university',
        'User.role',
        'Listing.embedding',
        'Listing.brand',
        'Listing.acceptsDirectPayment',
        'Offer.price',
        'Transaction.meetupCode',
      ]),
    );
  });


  it('leaves no remaining schema drift after migrate deploy', () => {
    const result = spawnSync(
      'npx',
      ['prisma', 'migrate', 'diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma'],
      {
        cwd: BACKEND_ROOT,
        env: { ...process.env, DATABASE_URL: TEST_URL },
        encoding: 'utf8',
      },
    );

    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/No difference detected/i);
  });
});

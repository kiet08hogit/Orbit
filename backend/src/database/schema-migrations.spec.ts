import { execFileSync, spawnSync } from 'child_process';
import * as path from 'path';
import { Client } from 'pg';

const BACKEND_ROOT = path.join(__dirname, '../..');
const TEST_DB = 'orbit_session_d_migrate_test';

function localPostgresUrl(database: string): string {
  const source =
    process.env.ORBIT_MIGRATE_ADMIN_URL ||
    process.env.DATABASE_URL ||
    'postgresql://hokiet.nguyen@127.0.0.1:5432/postgres';
  const url = new URL(source);
  if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') {
    throw new Error(`schema migration tests only run against local Postgres, got ${url.hostname}`);
  }
  url.pathname = `/${database}`;
  return url.toString();
}

const ADMIN_URL = localPostgresUrl('postgres');
const TEST_URL = localPostgresUrl(TEST_DB);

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

import { execFileSync } from 'child_process';
import * as path from 'path';
import { Client, Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { ListingsService } from './listings.service';

const BACKEND_ROOT = path.join(__dirname, '../../..');
const TEST_DB = 'orbit_backend_fixes_backfill_test';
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
  const adminUrl = process.env.MIGRATE_TEST_ADMIN_URL?.trim() || LOCAL_ADMIN_URL;
  assertLocalAdminHost(adminUrl);
  return {
    adminUrl: withDatabase(adminUrl, 'postgres'),
    testUrl: withDatabase(adminUrl, TEST_DB),
  };
}

const { adminUrl: ADMIN_URL, testUrl: TEST_URL } = resolveMigrateUrls();

async function withClient<T>(url: string, fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

describe('backfillEmbeddings', () => {
  let pool: Pool;
  let prisma: PrismaClient;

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

    pool = new Pool({ connectionString: TEST_URL });
    prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
    await prisma.$connect();
  }, 60000);

  afterAll(async () => {
    await prisma?.$disconnect();
    await pool?.end();
    await withClient(ADMIN_URL, async (admin) => {
      await admin.query(`DROP DATABASE IF EXISTS "${TEST_DB}"`);
    });
  });

  it('rewrites a listing that already has an embedding', async () => {
    const seller = await prisma.user.create({
      data: {
        clerkUserId: `backfill_seller_${Date.now()}`,
        email: `backfill_${Date.now()}@uni.edu`,
      },
    });
    const listing = await prisma.listing.create({
      data: {
        title: 'Desk lamp',
        description: 'Warm light',
        price: 20,
        category: 'OTHER',
        sellerId: seller.id,
      },
    });
    const previous = `[${Array.from({ length: 768 }, () => 0.01).join(',')}]`;
    await prisma.$executeRaw`UPDATE "Listing" SET embedding = ${previous}::vector WHERE id = ${listing.id}`;

    const nextValues = Array.from({ length: 768 }, () => 0.42);
    const aiService = {
      generateEmbedding: jest.fn().mockResolvedValue(nextValues),
    };
    const service = new ListingsService(
      prisma as any,
      {} as any,
      aiService as any,
      {} as any,
      { clear: jest.fn() } as any,
      {} as any,
    );

    await service.backfillEmbeddings();

    expect(aiService.generateEmbedding).toHaveBeenCalledWith('Desk lamp. Warm light');
    const rows = await prisma.$queryRaw<{ embedding: string }[]>`
      SELECT embedding::text AS embedding FROM "Listing" WHERE id = ${listing.id}
    `;
    expect(rows[0].embedding).toContain('0.42');
    expect(rows[0].embedding).not.toEqual(previous);
  }, 20000);
});

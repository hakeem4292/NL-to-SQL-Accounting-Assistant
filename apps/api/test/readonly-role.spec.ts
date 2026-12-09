import { resolve } from 'node:path';
import { Test } from '@nestjs/testing';
import dotenv from 'dotenv';
import { expand } from 'dotenv-expand';
import { Pool } from 'pg';
import { AppModule } from '../src/app.module';
import { AI_READONLY_POOL } from '../src/database/readonly-pool.provider';
import { HealthController } from '../src/health/health.controller';

const rootEnv = dotenv.config({ path: resolve(process.cwd(), '../../.env') });
expand(rootEnv);

const ALLOWED_TABLES = [
  'accounts',
  'customers',
  'invoices',
  'invoice_items',
  'payments',
  'expenses',
] as const;

describe('ai_readonly PostgreSQL role & DatabaseModule', () => {
  let adminPool: Pool;
  let roleOnlyPool: Pool;
  let nestPool: Pool;
  let healthController: HealthController;
  let closeApp: () => Promise<void>;

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;
    const readonlyUrl = process.env.AI_READONLY_DATABASE_URL;

    if (!databaseUrl || !readonlyUrl) {
      throw new Error('DATABASE_URL and AI_READONLY_DATABASE_URL must be set to run DB tests.');
    }

    adminPool = new Pool({ connectionString: databaseUrl });
    // Connect directly as ai_readonly without client-side options to prove role-level settings work too
    roleOnlyPool = new Pool({ connectionString: readonlyUrl });

    // Create a non-allowed schema & table as admin to verify cross-schema read denial
    await adminPool.query('CREATE SCHEMA IF NOT EXISTS private_audit');
    await adminPool.query(
      'CREATE TABLE IF NOT EXISTS private_audit.secrets (id SERIAL PRIMARY KEY, note TEXT NOT NULL)',
    );
    await adminPool.query("INSERT INTO private_audit.secrets (note) VALUES ('internal-only')");

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const app = moduleRef.createNestApplication();
    await app.init();

    nestPool = moduleRef.get<Pool>(AI_READONLY_POOL);
    healthController = moduleRef.get(HealthController);
    closeApp = () => app.close();
  });

  afterAll(async () => {
    if (adminPool) {
      await adminPool.query('DROP SCHEMA IF EXISTS private_audit CASCADE');
      await adminPool.end();
    }
    if (roleOnlyPool) {
      await roleOnlyPool.end();
    }
    if (closeApp) {
      await closeApp();
    }
  });

  it('reports both admin and readonly database connections healthy via HealthController', async () => {
    const result = await healthController.check();
    expect(result).toEqual({
      status: 'ok',
      database: {
        admin: 'up',
        readonly: 'up',
      },
    });
  });

  it.each(ALLOWED_TABLES)('allows SELECT on allowed table %s', async (tableName) => {
    const result = await nestPool.query<{ row_count: number }>(
      `SELECT COUNT(*)::int AS row_count FROM "${tableName}"`,
    );
    expect(result.rows[0]?.row_count).toBeGreaterThanOrEqual(0);
  });

  it('rejects INSERT, UPDATE, DELETE, DROP, and CREATE statements', async () => {
    const forbiddenStatements = [
      "INSERT INTO customers (name, email) VALUES ('Evil', 'evil@example.com')",
      "UPDATE customers SET name = 'Hacked' WHERE id = 1",
      'DELETE FROM customers WHERE id = 1',
      'DROP TABLE customers',
      'CREATE TABLE unauthorized_table (id INT)',
    ];

    for (const sql of forbiddenStatements) {
      await expect(nestPool.query(sql)).rejects.toThrow();
      await expect(roleOnlyPool.query(sql)).rejects.toThrow();
    }
  });

  it('cancels queries exceeding the 5-second statement_timeout', async () => {
    await expect(nestPool.query('SELECT pg_sleep(10)')).rejects.toThrow(
      /canceling statement due to statement timeout/i,
    );
  }, 15_000);

  it('denies reading from _prisma_migrations, restricted schemas, and pg_authid', async () => {
    await expect(nestPool.query('SELECT * FROM "_prisma_migrations"')).rejects.toThrow(
      /permission denied/i,
    );
    await expect(nestPool.query('SELECT * FROM private_audit.secrets')).rejects.toThrow(
      /permission denied/i,
    );
    await expect(nestPool.query('SELECT * FROM pg_catalog.pg_authid')).rejects.toThrow(
      /permission denied/i,
    );
  });
});

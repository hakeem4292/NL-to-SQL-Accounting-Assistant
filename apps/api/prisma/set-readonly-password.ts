import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { expand } from 'dotenv-expand';
import { Client } from 'pg';

const rootEnv = dotenv.config({ path: resolve(process.cwd(), '../../.env') });
expand(rootEnv);

const localEnv = dotenv.config({ path: resolve(process.cwd(), '.env') });
expand(localEnv);

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  const readonlyPassword = process.env.AI_READONLY_PASSWORD;

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to configure ai_readonly password.');
  }
  if (!readonlyPassword) {
    throw new Error('AI_READONLY_PASSWORD is required to configure ai_readonly password.');
  }

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    const escapedPassword = client.escapeLiteral(readonlyPassword);
    await client.query(`ALTER ROLE ai_readonly WITH PASSWORD ${escapedPassword}`);
    console.log('Updated password for PostgreSQL role ai_readonly.');
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error('Failed to set ai_readonly password:', error);
  process.exit(1);
});

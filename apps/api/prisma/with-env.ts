import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { expand } from 'dotenv-expand';

const rootEnv = dotenv.config({ path: resolve(process.cwd(), '../../.env') });
expand(rootEnv);

const localEnv = dotenv.config({ path: resolve(process.cwd(), '.env') });
expand(localEnv);

const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
  console.error('Usage: tsx prisma/with-env.ts <command> [...args]');
  process.exit(1);
}

const result = spawnSync(cmd, args, {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: process.env,
});

process.exit(result.status ?? 1);

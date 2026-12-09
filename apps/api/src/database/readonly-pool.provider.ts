import type { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import type { Env } from '../config/env.schema';

export const AI_READONLY_POOL = Symbol('AI_READONLY_POOL');

export const readonlyPoolProvider: Provider = {
  provide: AI_READONLY_POOL,
  inject: [ConfigService],
  useFactory: (configService: ConfigService<Env, true>): Pool => {
    const connectionString = configService.get('AI_READONLY_DATABASE_URL', { infer: true });

    // Enforce read-only transactions and a 5s statement timeout at the connection level
    // in addition to the ai_readonly PostgreSQL role defaults.
    return new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      options: '-c default_transaction_read_only=on -c statement_timeout=5000',
    });
  },
};

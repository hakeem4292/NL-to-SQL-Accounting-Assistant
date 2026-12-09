import { Global, Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { PrismaService } from './prisma.service';
import { AI_READONLY_POOL, readonlyPoolProvider } from './readonly-pool.provider';

@Global()
@Module({
  providers: [PrismaService, readonlyPoolProvider],
  exports: [PrismaService, AI_READONLY_POOL],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(AI_READONLY_POOL) private readonly readonlyPool: Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.readonlyPool.end();
  }
}

import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { Pool } from 'pg';
import { AI_READONLY_POOL } from '../database/readonly-pool.provider';
import { PrismaService } from '../database/prisma.service';

interface HealthCheckResult {
  status: 'ok' | 'degraded';
  database: {
    admin: 'up' | 'down';
    readonly: 'up' | 'down';
  };
}

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AI_READONLY_POOL) private readonly readonlyPool: Pool,
  ) {}

  @Get()
  async check(): Promise<HealthCheckResult> {
    const [adminOk, readonlyOk] = await Promise.all([
      this.checkAdminConnection(),
      this.checkReadonlyConnection(),
    ]);

    const result: HealthCheckResult = {
      status: adminOk && readonlyOk ? 'ok' : 'degraded',
      database: {
        admin: adminOk ? 'up' : 'down',
        readonly: readonlyOk ? 'up' : 'down',
      },
    };

    if (!adminOk || !readonlyOk) {
      throw new ServiceUnavailableException(result);
    }

    return result;
  }

  private async checkAdminConnection(): Promise<boolean> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  private async checkReadonlyConnection(): Promise<boolean> {
    try {
      await this.readonlyPool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }
}

import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';

/** GET /health: tells you whether the API can reach the database. */
@Controller('health')
export class HealthController {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  @Get()
  async check(): Promise<{ status: 'ok'; database: 'up' }> {
    const db = this.connection.db;
    if (!db) {
      throw new ServiceUnavailableException({ status: 'error', database: 'down' });
    }
    try {
      await db.admin().ping();
    } catch {
      throw new ServiceUnavailableException({ status: 'error', database: 'down' });
    }
    return { status: 'ok', database: 'up' };
  }
}

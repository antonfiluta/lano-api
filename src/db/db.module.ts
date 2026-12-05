import {
  Global,
  Inject,
  Logger,
  Module,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { Env } from '../config/env.js';
import { DRIZZLE } from './db.constants.js';
import type { Db } from './db.types.js';
import * as schema from './schema/index.js';
import { ConfigModule } from '../config/config.module.js';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: DRIZZLE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): Db => {
        const logger = new Logger('Database');
        const pool = new Pool({
          connectionString: config.get('DATABASE_URL', { infer: true }),
          ssl: { rejectUnauthorized: false },
        });
        pool.on('error', (error) =>
          logger.error(`Idle client error: ${error.message}`),
        );

        return drizzle({ client: pool, schema, casing: 'snake_case' });
      },
    },
  ],
  exports: [DRIZZLE],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async onApplicationShutdown(): Promise<void> {
    await this.db.$client.end();
  }
}

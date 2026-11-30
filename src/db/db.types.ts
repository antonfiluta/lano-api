import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import type * as schema from './schema/index.js';

export type Db = NodePgDatabase<typeof schema> & { $client: Pool };

import { env } from '../src/config/env.js';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

const pool = new Pool({ connectionString: env.DATABASE_URL });
const db = drizzle({ client: pool });
await migrate(db, { migrationsFolder: './drizzle' });
await pool.end();

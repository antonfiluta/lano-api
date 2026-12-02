import { Inject, Injectable } from '@nestjs/common';
import { and, isNull, sql } from 'drizzle-orm';
import { eq } from 'drizzle-orm';
import { DRIZZLE } from '../../db/db.constants.js';
import type { Db } from '../../db/db.types.js';
import { users } from '../../db/schema/index.js';

const publicUserColumns = {
  id: users.id,
  email: users.email,
  name: users.name,
  occupation: users.occupation,
  role: users.role,
  createdAt: users.createdAt,
};

export type PublicUser = {
  [K in keyof typeof publicUserColumns]: (typeof users.$inferSelect)[K];
};

export interface UserCredentials {
  user: PublicUser;
  passwordHash: string | null;
}

@Injectable()
export class UsersRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async create(values: {
    email: string;
    name: string;
    passwordHash: string;
  }): Promise<PublicUser> {
    const [user] = await this.db
      .insert(users)
      .values(values)
      .returning(publicUserColumns);
    return user;
  }

  async findById(id: string): Promise<PublicUser | null> {
    const [user] = await this.db
      .select(publicUserColumns)
      .from(users)
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .limit(1);
    return user ?? null;
  }

  async findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    const [row] = await this.db
      .select({ ...publicUserColumns, passwordHash: users.passwordHash })
      .from(users)
      .where(
        and(sql`lower(${users.email}) = ${email}`, isNull(users.deletedAt)),
      )
      .limit(1);
    if (!row) return null;

    const { passwordHash, ...user } = row;
    return { user, passwordHash };
  }

  async findByEmail(email: string): Promise<PublicUser | null> {
    const [user] = await this.db
      .select(publicUserColumns)
      .from(users)
      .where(
        and(sql`lower(${users.email}) = ${email}`, isNull(users.deletedAt)),
      )
      .limit(1);
    return user ?? null;
  }

  async updateProfile(
    id: string,
    values: { name?: string; occupation?: string | null },
  ): Promise<PublicUser | null> {
    const [user] = await this.db
      .update(users)
      .set(values)
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .returning(publicUserColumns);
    return user ?? null;
  }
}

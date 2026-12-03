import { Inject, Injectable } from '@nestjs/common';
import { and, inArray, isNull, sql } from 'drizzle-orm';
import { eq } from 'drizzle-orm';
import { DRIZZLE } from '../../db/db.constants.js';
import type { Db } from '../../db/db.types.js';
import {
  boardMembers,
  boards,
  refreshTokens,
  tasks,
  users,
} from '../../db/schema/index.js';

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

export type DeleteAccountResult =
  | { status: 'ok' }
  | { status: 'not_found' }
  | { status: 'blocked'; boardTitles: string[] };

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

  async findPasswordHash(
    id: string,
  ): Promise<{ passwordHash: string | null } | null> {
    const [row] = await this.db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<boolean> {
    const rows = await this.db
      .update(users)
      .set({ passwordHash })
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .returning({ id: users.id });
    return rows.length === 1;
  }

  // Soft delete of the account. One transaction, so nothing is half done.
  async deleteAccount(userId: string): Promise<DeleteAccountResult> {
    return this.db.transaction(async (tx): Promise<DeleteAccountResult> => {
      // The boards I own, with the number of their members
      const owned = await tx
        .select({
          id: boards.id,
          title: boards.title,
          memberCount: sql<number>`(SELECT count(*)::int FROM board_members m WHERE m.board_id = boards.id)`,
        })
        .from(boards)
        .innerJoin(
          boardMembers,
          and(
            eq(boardMembers.boardId, boards.id),
            eq(boardMembers.userId, userId),
            eq(boardMembers.role, 'owner'),
          ),
        )
        .where(isNull(boards.deletedAt));

      // A board with other members must be transferred first: we never delete other people's work
      const shared = owned.filter((board) => board.memberCount > 1);
      if (shared.length > 0) {
        return {
          status: 'blocked',
          boardTitles: shared.map((board) => board.title),
        };
      }

      const now = new Date();

      // Boards where I am alone go to trash together with me
      const soloIds = owned.map((board) => board.id);
      if (soloIds.length > 0) {
        await tx
          .update(boards)
          .set({ deletedAt: now })
          .where(inArray(boards.id, soloIds));
      }

      await tx
        .update(tasks)
        .set({ assigneeId: null })
        .where(eq(tasks.assigneeId, userId));
      await tx.delete(boardMembers).where(eq(boardMembers.userId, userId));
      await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(
          and(
            eq(refreshTokens.userId, userId),
            isNull(refreshTokens.revokedAt),
          ),
        );

      const rows = await tx
        .update(users)
        .set({ deletedAt: now })
        .where(and(eq(users.id, userId), isNull(users.deletedAt)))
        .returning({ id: users.id });

      return rows.length === 1 ? { status: 'ok' } : { status: 'not_found' };
    });
  }
}

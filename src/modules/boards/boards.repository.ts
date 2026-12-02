import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { DRIZZLE } from '../../db/db.constants.js';
import type { Db } from '../../db/db.types.js';
import { boardMembers, boards, tasks, users } from '../../db/schema/index.js';
import type { BoardRole } from './board-permissions.js';
import { boardListOrder } from './board-order.js';

const publicBoardColumns = {
  id: boards.id,
  title: boards.title,
  icon: boards.icon,
  description: boards.description,
  archivedAt: boards.archivedAt,
  createdAt: boards.createdAt,
  updatedAt: boards.updatedAt,
};

export type PublicBoard = {
  [K in keyof typeof publicBoardColumns]: (typeof boards.$inferSelect)[K];
};
export type BoardWithRole = PublicBoard & {
  role: BoardRole;
  isFavorite: boolean;
};

export type ChangeRoleResult = 'updated' | 'not_found' | 'is_owner';
export type TransferResult = 'ok' | 'target_not_member' | 'not_owner';

@Injectable()
export class BoardsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async createWithOwner(
    values: { title: string; description: string },
    ownerId: string,
  ): Promise<BoardWithRole> {
    return this.db.transaction(async (tx) => {
      const [board] = await tx
        .insert(boards)
        .values(values)
        .returning(publicBoardColumns);
      await tx
        .insert(boardMembers)
        .values({ boardId: board.id, userId: ownerId, role: 'owner' });
      return { ...board, role: 'owner' as const, isFavorite: false };
    });
  }

  async findById(id: string): Promise<PublicBoard | null> {
    const [board] = await this.db
      .select(publicBoardColumns)
      .from(boards)
      .where(and(eq(boards.id, id), isNull(boards.deletedAt)))
      .limit(1);
    return board ?? null;
  }

  findManyByUser(userId: string): Promise<BoardWithRole[]> {
    return this.db
      .select({
        ...publicBoardColumns,
        role: boardMembers.role,
        isFavorite: boardMembers.isFavorite,
      })
      .from(boards)
      .innerJoin(boardMembers, eq(boardMembers.boardId, boards.id))
      .where(and(eq(boardMembers.userId, userId), isNull(boards.deletedAt)))
      .orderBy(...boardListOrder);
  }

  async update(
    id: string,
    values: { title?: string; icon?: string; description?: string },
  ): Promise<PublicBoard | null> {
    const [board] = await this.db
      .update(boards)
      .set(values)
      .where(and(eq(boards.id, id), isNull(boards.deletedAt)))
      .returning(publicBoardColumns);
    return board ?? null;
  }

  async softDelete(id: string): Promise<boolean> {
    const rows = await this.db
      .update(boards)
      .set({ deletedAt: new Date() })
      .where(and(eq(boards.id, id), isNull(boards.deletedAt)))
      .returning({ id: boards.id });
    return rows.length === 1;
  }

  // Duplicate member -> Postgres 23505 -> the filter returns 409
  async addMember(
    boardId: string,
    userId: string,
    role: Exclude<BoardRole, 'owner'>,
  ) {
    const [member] = await this.db
      .insert(boardMembers)
      .values({ boardId, userId, role })
      .returning({
        userId: boardMembers.userId,
        role: boardMembers.role,
        joinedAt: boardMembers.joinedAt,
      });
    return member;
  }

  async removeMember(boardId: string, userId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .delete(boardMembers)
        .where(
          and(
            eq(boardMembers.boardId, boardId),
            eq(boardMembers.userId, userId),
          ),
        )
        .returning({ userId: boardMembers.userId });
      if (rows.length !== 1) return false;

      await tx
        .update(tasks)
        .set({ assigneeId: null })
        .where(and(eq(tasks.boardId, boardId), eq(tasks.assigneeId, userId)));
      return true;
    });
  }

  async changeRole(
    boardId: string,
    userId: string,
    role: Exclude<BoardRole, 'owner'>,
  ): Promise<ChangeRoleResult> {
    const updated = await this.db
      .update(boardMembers)
      .set({ role })
      .where(
        and(
          eq(boardMembers.boardId, boardId),
          eq(boardMembers.userId, userId),
          ne(boardMembers.role, 'owner'),
        ),
      )
      .returning({ userId: boardMembers.userId });
    if (updated.length === 1) return 'updated';

    const [existing] = await this.db
      .select({ role: boardMembers.role })
      .from(boardMembers)
      .where(
        and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, userId)),
      )
      .limit(1);
    return existing ? 'is_owner' : 'not_found';
  }

  async transferOwnership(
    boardId: string,
    fromUserId: string,
    toUserId: string,
  ): Promise<TransferResult> {
    return this.db.transaction(async (tx) => {
      const [target] = await tx
        .select({ userId: boardMembers.userId })
        .from(boardMembers)
        .where(
          and(
            eq(boardMembers.boardId, boardId),
            eq(boardMembers.userId, toUserId),
          ),
        )
        .limit(1);
      if (!target) return 'target_not_member';

      const demoted = await tx
        .update(boardMembers)
        .set({ role: 'moderator' })
        .where(
          and(
            eq(boardMembers.boardId, boardId),
            eq(boardMembers.userId, fromUserId),
            eq(boardMembers.role, 'owner'),
          ),
        )
        .returning({ userId: boardMembers.userId });
      if (demoted.length !== 1) return 'not_owner';

      await tx
        .update(boardMembers)
        .set({ role: 'owner' })
        .where(
          and(
            eq(boardMembers.boardId, boardId),
            eq(boardMembers.userId, toUserId),
          ),
        );
      return 'ok';
    });
  }

  async setFavorite(
    boardId: string,
    userId: string,
    isFavorite: boolean,
  ): Promise<boolean> {
    const rows = await this.db
      .update(boardMembers)
      .set({ isFavorite })
      .where(
        and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, userId)),
      )
      .returning({ userId: boardMembers.userId });
    return rows.length === 1;
  }

  listMembers(boardId: string) {
    return this.db
      .select({
        userId: boardMembers.userId,
        role: boardMembers.role,
        joinedAt: boardMembers.joinedAt,
        name: users.name,
        email: users.email,
        occupation: users.occupation,
      })
      .from(boardMembers)
      .innerJoin(users, eq(users.id, boardMembers.userId))
      .where(and(eq(boardMembers.boardId, boardId), isNull(users.deletedAt)))
      .orderBy(asc(boardMembers.joinedAt));
  }
}

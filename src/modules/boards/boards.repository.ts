import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { DRIZZLE } from '../../db/db.constants.js';
import type { Db } from '../../db/db.types.js';
import { boardMembers, boards } from '../../db/schema/index.js';
import type { BoardRole } from './board-permissions.service.js';

// Единственные колонки, которые могут покинуть репозиторий.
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

@Injectable()
export class BoardsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async createWithOwner(
    values: { title: string; description: string },
    ownerId: string,
  ): Promise<PublicBoard> {
    return this.db.transaction(async (tx) => {
      const [board] = await tx
        .insert(boards)
        .values(values)
        .returning(publicBoardColumns);
      await tx
        .insert(boardMembers)
        .values({ boardId: board.id, userId: ownerId, role: 'owner' });
      return board;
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

  async findManyByUser(userId: string): Promise<BoardWithRole[]> {
    const rows = await this.db
      .select({
        ...publicBoardColumns,
        role: boardMembers.role,
        isFavorite: boardMembers.isFavorite,
      })
      .from(boards)
      .innerJoin(boardMembers, eq(boardMembers.boardId, boards.id))
      .where(and(eq(boardMembers.userId, userId), isNull(boards.deletedAt)))
      .orderBy(desc(boards.updatedAt));
    return rows as BoardWithRole[];
  }

  async update(
    id: string,
    values: { title?: string; icon?: string; description?: string },
  ): Promise<PublicBoard> {
    const [board] = await this.db
      .update(boards)
      .set(values)
      .where(and(eq(boards.id, id), isNull(boards.deletedAt)))
      .returning(publicBoardColumns);
    if (!board) {
      throw new NotFoundException({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found',
      });
    }
    return board;
  }

  async softDelete(id: string): Promise<void> {
    const rows = await this.db
      .update(boards)
      .set({ deletedAt: new Date() })
      .where(and(eq(boards.id, id), isNull(boards.deletedAt)))
      .returning({ id: boards.id });
    if (rows.length === 0) {
      throw new NotFoundException({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found',
      });
    }
  }
}

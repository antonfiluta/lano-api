import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, isNull, ne } from 'drizzle-orm';
import { DRIZZLE } from '../../db/db.constants.js';
import type { Db } from '../../db/db.types.js';
import { boardMembers, boards, users } from '../../db/schema/index.js';
import type { BoardRole } from './board-permissions.service.js';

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

  async addMember(
    boardId: string,
    userId: string,
    role: 'moderator' | 'member',
  ): Promise<void> {
    await this.db.insert(boardMembers).values({ boardId, userId, role });
  }

  async removeMember(boardId: string, userId: string): Promise<void> {
    const rows = await this.db
      .delete(boardMembers)
      .where(
        and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, userId)),
      )
      .returning({ userId: boardMembers.userId });
    if (rows.length === 0) {
      throw new NotFoundException({
        code: 'MEMBER_NOT_FOUND',
        message: 'Member not found',
      });
    }
  }

  async changeRole(
    boardId: string,
    userId: string,
    role: 'moderator' | 'member',
  ): Promise<void> {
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

    if (updated.length === 1) return;

    const [existing] = await this.db
      .select({ role: boardMembers.role })
      .from(boardMembers)
      .where(
        and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, userId)),
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundException({
        code: 'MEMBER_NOT_FOUND',
        message: 'Member not found',
      });
    }
    throw new ForbiddenException({
      code: 'CANNOT_CHANGE_OWNER_ROLE',
      message: 'Use transfer-ownership to change the owner',
    });
  }

  async transferOwnership(
    boardId: string,
    fromUserId: string,
    toUserId: string,
  ): Promise<void> {
    if (fromUserId === toUserId) {
      throw new BadRequestException({
        code: 'ALREADY_OWNER',
        message: 'You are already the owner',
      });
    }

    await this.db.transaction(async (tx) => {
      // 1. Новый owner должен уже быть участником — никаких «незнакомцев» в owner'ах.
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
      if (!target) {
        throw new BadRequestException({
          code: 'USER_NOT_MEMBER',
          message: 'Target user must already be a member of this board',
        });
      }

      // 2. СНАЧАЛА понижаем текущего owner'а.
      //    Если поменять порядок — 2-й UPDATE нарушит board_single_owner_idx (два owner'а → 23505).
      await tx
        .update(boardMembers)
        .set({ role: 'moderator' })
        .where(
          and(
            eq(boardMembers.boardId, boardId),
            eq(boardMembers.userId, fromUserId),
            eq(boardMembers.role, 'owner'),
          ),
        );

      // 3. Теперь повышаем нового owner'а — partial unique уже свободен.
      await tx
        .update(boardMembers)
        .set({ role: 'owner' })
        .where(
          and(
            eq(boardMembers.boardId, boardId),
            eq(boardMembers.userId, toUserId),
          ),
        );
    });
  }

  async setFavorite(
    boardId: string,
    userId: string,
    isFavorite: boolean,
  ): Promise<void> {
    const rows = await this.db
      .update(boardMembers)
      .set({ isFavorite })
      .where(
        and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, userId)),
      )
      .returning({ userId: boardMembers.userId });
    if (rows.length === 0) {
      throw new NotFoundException({
        code: 'MEMBER_NOT_FOUND',
        message: 'Member not found',
      });
    }
  }

  async listMembers(boardId: string) {
    return this.db
      .select({
        userId: boardMembers.userId,
        role: boardMembers.role,
        isFavorite: boardMembers.isFavorite,
        joinedAt: boardMembers.joinedAt,
        name: users.name,
        email: users.email,
        occupation: users.occupation,
      })
      .from(boardMembers)
      .innerJoin(users, eq(users.id, boardMembers.userId))
      .where(and(eq(boardMembers.boardId, boardId), isNull(users.deletedAt)));
  }
}

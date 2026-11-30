import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { DRIZZLE } from '../../db/db.constants.js';
import type { Db } from '../../db/db.types.js';
import { boardMembers, boards } from '../../db/schema/index.js';
import {
  meetsMinRole,
  type BoardAction,
  type BoardRole,
} from './board-permissions.js';

@Injectable()
export class BoardPermissionsService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async getRole(userId: string, boardId: string): Promise<BoardRole | null> {
    const [row] = await this.db
      .select({ role: boardMembers.role })
      .from(boardMembers)
      .innerJoin(boards, eq(boards.id, boardMembers.boardId))
      .where(
        and(
          eq(boardMembers.userId, userId),
          eq(boardMembers.boardId, boardId),
          isNull(boards.deletedAt),
        ),
      )
      .limit(1);
    return row?.role ?? null;
  }

  async assertCan(
    userId: string,
    boardId: string,
    action: BoardAction,
  ): Promise<BoardRole> {
    const role = await this.getRole(userId, boardId);
    if (!role) {
      throw new NotFoundException({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found',
      });
    }
    if (!meetsMinRole(role, action)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_ROLE',
        message: 'Not enough rights',
      });
    }
    return role;
  }
}

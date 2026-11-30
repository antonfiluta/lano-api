import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { DRIZZLE } from '../../db/db.constants.js';
import type { Db } from '../../db/db.types.js';
import { boardMembers, boardRolesEnum, boards } from '../../db/schema/index.js';

export type BoardRole = (typeof boardRolesEnum.enumValues)[number];

export const ROLE_LEVEL: Record<BoardRole, number> = {
  owner: 3,
  moderator: 2,
  member: 1,
};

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
    return (row?.role as BoardRole | undefined) ?? null;
  }

  async assertAtLeast(
    userId: string,
    boardId: string,
    minRole: BoardRole,
  ): Promise<BoardRole> {
    const role = await this.getRole(userId, boardId);
    if (!role) {
      throw new NotFoundException({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found',
      });
    }
    if (ROLE_LEVEL[role] < ROLE_LEVEL[minRole]) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_ROLE',
        message: `Requires ${minRole} or higher`,
      });
    }
    return role;
  }

  roleRank(role: BoardRole): number {
    return ROLE_LEVEL[role];
  }
}

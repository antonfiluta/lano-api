import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { DRIZZLE } from '../../db/db.constants.js';
import type { Db } from '../../db/db.types.js';
import { boardMembers, boards, tasks } from '../../db/schema/index.js';
import { boardListOrder } from '../boards/board-order.js';

const countWhere = (condition: SQL) =>
  sql<number>`(count(${tasks.id}) FILTER (WHERE ${condition}))::int`;

@Injectable()
export class DashboardRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  findBoardRows(userId: string, today: string) {
    const mine = eq(tasks.creditedUserId, userId);
    const done = eq(tasks.status, 'completed');
    const overdue = sql`${tasks.status} <> 'completed' AND ${tasks.dueDate} < ${today}::date`;

    return (
      this.db
        .select({
          id: boards.id,
          title: boards.title,
          icon: boards.icon,
          description: boards.description,
          createdAt: boards.createdAt,
          archivedAt: boards.archivedAt,
          role: boardMembers.role,
          isFavorite: boardMembers.isFavorite,
          taskCount: sql<number>`count(${tasks.id})::int`,
          completedCount: countWhere(done),
          overdueCount: countWhere(overdue),
          myTaskCount: countWhere(mine),
          myCompletedCount: countWhere(sql`${mine} AND ${done}`),
          myOverdueCount: countWhere(sql`${mine} AND ${overdue}`),
        })
        .from(boardMembers)
        .innerJoin(
          boards,
          and(eq(boards.id, boardMembers.boardId), isNull(boards.deletedAt)),
        )
        // LEFT JOIN: a board without tasks must still appear (with zeros)
        .leftJoin(
          tasks,
          and(eq(tasks.boardId, boards.id), isNull(tasks.deletedAt)),
        )
        .where(eq(boardMembers.userId, userId))
        .groupBy(boards.id, boardMembers.role, boardMembers.isFavorite)
        .orderBy(...boardListOrder)
    );
  }
}

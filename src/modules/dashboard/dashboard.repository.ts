import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  lte,
  ne,
  sql,
  type SQL,
} from 'drizzle-orm';
import { DRIZZLE } from '../../db/db.constants.js';
import type { Db } from '../../db/db.types.js';
import { boardMembers, boards, tasks, users } from '../../db/schema/index.js';
import { boardListOrder } from '../boards/board-order.js';

// count(...) FILTER (WHERE ...) = several counters in ONE pass over the data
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

  // Completed tasks of the user per LOCAL day. Hidden tasks are included on purpose.
  completedByDay(userId: string, since: Date, timeZone: string) {
    const day = sql<string>`to_char(${tasks.completedAt} AT TIME ZONE ${timeZone}, 'YYYY-MM-DD')`;

    return (
      this.db
        .select({ day, count: count() })
        .from(tasks)
        .innerJoin(
          boardMembers,
          and(
            eq(boardMembers.boardId, tasks.boardId),
            eq(boardMembers.userId, userId),
          ),
        )
        .innerJoin(
          boards,
          and(eq(boards.id, tasks.boardId), isNull(boards.deletedAt)),
        )
        .where(
          and(
            eq(tasks.creditedUserId, userId),
            isNull(tasks.deletedAt),
            isNotNull(tasks.completedAt),
            gte(tasks.completedAt, since),
          ),
        )
        // GROUP BY 1 (the first column): a grouping by the expression itself does not work,
        // because the time zone is a query parameter and Postgres sees two different parameters.
        .groupBy(sql`1`)
    );
  }

  distribution(userId: string) {
    return this.db
      .select({
        status: tasks.status,
        priority: tasks.priority,
        count: count(),
      })
      .from(tasks)
      .innerJoin(
        boardMembers,
        and(
          eq(boardMembers.boardId, tasks.boardId),
          eq(boardMembers.userId, userId),
        ),
      )
      .innerJoin(
        boards,
        and(eq(boards.id, tasks.boardId), isNull(boards.deletedAt)),
      )
      .where(and(eq(tasks.creditedUserId, userId), isNull(tasks.deletedAt)))
      .groupBy(tasks.status, tasks.priority);
  }

  // My open tasks with a due date up to `upTo`. Hidden tasks are not "in focus".
  focusTasks(userId: string, upTo: string) {
    return this.db
      .select({
        id: tasks.id,
        title: tasks.title,
        status: tasks.status,
        priority: tasks.priority,
        dueDate: tasks.dueDate,
        boardId: boards.id,
        boardTitle: boards.title,
        boardIcon: boards.icon,
      })
      .from(tasks)
      .innerJoin(
        boardMembers,
        and(
          eq(boardMembers.boardId, tasks.boardId),
          eq(boardMembers.userId, userId),
        ),
      )
      .innerJoin(
        boards,
        and(eq(boards.id, tasks.boardId), isNull(boards.deletedAt)),
      )
      .where(
        and(
          eq(tasks.creditedUserId, userId),
          isNull(tasks.deletedAt),
          isNull(tasks.hiddenAt),
          ne(tasks.status, 'completed'),
          isNotNull(tasks.dueDate),
          lte(tasks.dueDate, upTo),
        ),
      )
      .orderBy(asc(tasks.dueDate), desc(tasks.priority), asc(tasks.id))
      .limit(200);
  }

  // Tasks per member of one board (credited tasks, hidden included)
  workload(boardId: string, today: string) {
    const open = sql`${tasks.status} <> 'completed'`;
    const overdue = sql`${tasks.status} <> 'completed' AND ${tasks.dueDate} < ${today}::date`;

    return this.db
      .select({
        userId: boardMembers.userId,
        name: users.name,
        open: countWhere(open),
        overdue: countWhere(overdue),
        completed: countWhere(eq(tasks.status, 'completed')),
      })
      .from(boardMembers)
      .innerJoin(users, eq(users.id, boardMembers.userId))
      .leftJoin(
        tasks,
        and(
          eq(tasks.boardId, boardMembers.boardId),
          eq(tasks.creditedUserId, boardMembers.userId),
          isNull(tasks.deletedAt),
        ),
      )
      .where(and(eq(boardMembers.boardId, boardId), isNull(users.deletedAt)))
      .groupBy(boardMembers.userId, users.name);
  }
}

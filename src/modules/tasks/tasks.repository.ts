import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  eq,
  isNotNull,
  isNull,
  ne,
  sql,
  type SQL,
} from 'drizzle-orm';
import { DRIZZLE } from '../../db/db.constants.js';
import type { Db, DbTx } from '../../db/db.types.js';
import { boards, comments, tasks } from '../../db/schema/index.js';
import { resolvePosition } from './task-placement.js';
import { statusFields } from './task-status.js';
import type { ListTasksQueryDto } from './tasks.schemas.js';
import type { MoveError, TaskPriority, TaskStatus } from './tasks.types.js';

const publicTaskColumns = {
  id: tasks.id,
  title: tasks.title,
  description: tasks.description,
  status: tasks.status,
  priority: tasks.priority,
  kanbanPosition: tasks.kanbanPosition,
  listPosition: tasks.listPosition,
  assigneeId: tasks.assigneeId,
  createdById: tasks.createdById,
  creditedUserId: tasks.creditedUserId,
  boardId: tasks.boardId,
  dueDate: tasks.dueDate,
  completedAt: tasks.completedAt,
  hiddenAt: tasks.hiddenAt,
  createdAt: tasks.createdAt,
  updatedAt: tasks.updatedAt,
};

export type PublicTask = {
  [K in keyof typeof publicTaskColumns]: (typeof tasks.$inferSelect)[K];
};

const taskListColumns = {
  ...publicTaskColumns,
  commentCount: sql<number>`(
    SELECT count(*)::int FROM ${comments}
    WHERE ${comments.taskId} = ${tasks.id} AND ${comments.deletedAt} IS NULL
  )`,
};

export type TaskListItem = PublicTask & { commentCount: number };

export interface CreateTaskInput {
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string | null;
  dueDate: string | null;
  boardId: string;
  createdById: string;
}

export interface UpdateTaskValues {
  title?: string;
  description?: string | null;
  priority?: TaskPriority;
  assigneeId?: string | null;
  dueDate?: string | null;
  hiddenAt?: Date | null;
}

export type StatusCounts = {
  byStatus: Record<TaskStatus, number>;
  total: number;
};

// Serializes all create/move operations of ONE board. NO KEY UPDATE does not
// block normal foreign-key checks of other inserts.
async function lockBoard(tx: DbTx, boardId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: boards.id })
    .from(boards)
    .where(and(eq(boards.id, boardId), isNull(boards.deletedAt)))
    .for('no key update');
  return rows.length === 1;
}

@Injectable()
export class TasksRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async create(input: CreateTaskInput): Promise<PublicTask | null> {
    return this.db.transaction(async (tx) => {
      if (!(await lockBoard(tx, input.boardId))) return null;

      const [kanban] = await tx
        .select({ max: sql<number | null>`max(${tasks.kanbanPosition})` })
        .from(tasks)
        .where(
          and(
            eq(tasks.boardId, input.boardId),
            eq(tasks.status, input.status),
            isNull(tasks.deletedAt),
            isNull(tasks.hiddenAt),
          ),
        );
      const [list] = await tx
        .select({ max: sql<number | null>`max(${tasks.listPosition})` })
        .from(tasks)
        .where(and(eq(tasks.boardId, input.boardId), isNull(tasks.deletedAt)));

      const [task] = await tx
        .insert(tasks)
        .values({
          ...input,
          ...statusFields(input.status),
          kanbanPosition: (kanban?.max ?? 0) + 1,
          listPosition: (list?.max ?? 0) + 1,
        })
        .returning(publicTaskColumns);
      return task;
    });
  }

  async findById(boardId: string, taskId: string): Promise<PublicTask | null> {
    const [task] = await this.db
      .select(publicTaskColumns)
      .from(tasks)
      .where(
        and(
          eq(tasks.id, taskId),
          eq(tasks.boardId, boardId),
          isNull(tasks.deletedAt),
        ),
      )
      .limit(1);
    return task ?? null;
  }

  findManyByBoard(
    boardId: string,
    filters: ListTasksQueryDto,
  ): Promise<TaskListItem[]> {
    const conditions: SQL[] = [
      eq(tasks.boardId, boardId),
      isNull(tasks.deletedAt),
    ];
    if (filters.status) conditions.push(eq(tasks.status, filters.status));
    if (filters.priority) conditions.push(eq(tasks.priority, filters.priority));
    if (filters.assigneeId)
      conditions.push(eq(tasks.assigneeId, filters.assigneeId));
    if (filters.hidden === 'exclude') conditions.push(isNull(tasks.hiddenAt));
    if (filters.hidden === 'only') conditions.push(isNotNull(tasks.hiddenAt));

    return this.db
      .select(taskListColumns)
      .from(tasks)
      .where(and(...conditions))
      .orderBy(asc(tasks.listPosition), asc(tasks.id));
  }

  async update(
    boardId: string,
    taskId: string,
    values: UpdateTaskValues,
  ): Promise<PublicTask | null> {
    const [task] = await this.db
      .update(tasks)
      .set(values)
      .where(
        and(
          eq(tasks.id, taskId),
          eq(tasks.boardId, boardId),
          isNull(tasks.deletedAt),
        ),
      )
      .returning(publicTaskColumns);
    return task ?? null;
  }

  async softDelete(boardId: string, taskId: string): Promise<boolean> {
    const rows = await this.db
      .update(tasks)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(tasks.id, taskId),
          eq(tasks.boardId, boardId),
          isNull(tasks.deletedAt),
        ),
      )
      .returning({ id: tasks.id });
    return rows.length === 1;
  }

  // Kanban move: can change the status, uses kanbanPosition
  async move(
    boardId: string,
    taskId: string,
    dto: {
      status: TaskStatus;
      afterTaskId?: string | null;
      beforeTaskId?: string | null;
    },
  ): Promise<PublicTask | MoveError | null> {
    if (dto.afterTaskId === taskId || dto.beforeTaskId === taskId)
      return 'self_reference';

    return this.db.transaction(async (tx) => {
      if (!(await lockBoard(tx, boardId))) return null;

      const [task] = await tx
        .select(publicTaskColumns)
        .from(tasks)
        .where(
          and(
            eq(tasks.id, taskId),
            eq(tasks.boardId, boardId),
            isNull(tasks.deletedAt),
          ),
        )
        .limit(1);
      if (!task) return null;

      // The visible tasks of the target column, without the moved task itself
      const column = await tx
        .select({ id: tasks.id, pos: tasks.kanbanPosition })
        .from(tasks)
        .where(
          and(
            eq(tasks.boardId, boardId),
            eq(tasks.status, dto.status),
            isNull(tasks.deletedAt),
            isNull(tasks.hiddenAt),
            ne(tasks.id, taskId),
          ),
        )
        .orderBy(asc(tasks.kanbanPosition), asc(tasks.id));

      const position = await resolvePosition(
        tx,
        column,
        dto,
        'kanban_position',
      );
      if (typeof position !== 'number') return position;

      const [updated] = await tx
        .update(tasks)
        .set({ ...statusFields(dto.status, task), kanbanPosition: position })
        .where(and(eq(tasks.id, taskId), eq(tasks.boardId, boardId)))
        .returning(publicTaskColumns);
      return updated;
    });
  }

  // List move: NEVER changes the status, uses listPosition
  async moveInList(
    boardId: string,
    taskId: string,
    dto: { afterTaskId?: string | null; beforeTaskId?: string | null },
  ): Promise<PublicTask | MoveError | null> {
    if (dto.afterTaskId === taskId || dto.beforeTaskId === taskId)
      return 'self_reference';

    return this.db.transaction(async (tx) => {
      if (!(await lockBoard(tx, boardId))) return null;

      const [task] = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(
          and(
            eq(tasks.id, taskId),
            eq(tasks.boardId, boardId),
            isNull(tasks.deletedAt),
          ),
        )
        .limit(1);
      if (!task) return null;

      // The whole visible list of the board, without the moved task
      const list = await tx
        .select({ id: tasks.id, pos: tasks.listPosition })
        .from(tasks)
        .where(
          and(
            eq(tasks.boardId, boardId),
            isNull(tasks.deletedAt),
            isNull(tasks.hiddenAt),
            ne(tasks.id, taskId),
          ),
        )
        .orderBy(asc(tasks.listPosition), asc(tasks.id));

      const position = await resolvePosition(tx, list, dto, 'list_position');
      if (typeof position !== 'number') return position;

      const [updated] = await tx
        .update(tasks)
        .set({ listPosition: position })
        .where(and(eq(tasks.id, taskId), eq(tasks.boardId, boardId)))
        .returning(publicTaskColumns);
      return updated;
    });
  }

  // Hidden tasks are INCLUDED on purpose: hiding must not change statistics.
  // creditedUserId is given -> counts only the tasks credited to this user.
  async statusCounts(
    boardId: string,
    creditedUserId?: string,
  ): Promise<StatusCounts> {
    const conditions: SQL[] = [
      eq(tasks.boardId, boardId),
      isNull(tasks.deletedAt),
    ];
    if (creditedUserId)
      conditions.push(eq(tasks.creditedUserId, creditedUserId));

    const rows = await this.db
      .select({ status: tasks.status, count: count() })
      .from(tasks)
      .where(and(...conditions))
      .groupBy(tasks.status);

    const byStatus: Record<TaskStatus, number> = {
      'to-do': 0,
      'in-progress': 0,
      completed: 0,
    };
    for (const row of rows) byStatus[row.status] = row.count;
    return {
      byStatus,
      total: Object.values(byStatus).reduce((sum, n) => sum + n, 0),
    };
  }
}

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
import { boards, tasks } from '../../db/schema/index.js';
import { statusFields } from './task-status.js';
import type { ListTasksQueryDto } from './tasks.schemas.js';
import type { TaskPriority, TaskStatus } from './tasks.types.js';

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

export type MoveError = 'self_reference' | 'invalid_order' | 'neighbor_invalid';
export type StatusCounts = {
  byStatus: Record<TaskStatus, number>;
  total: number;
};

// If two positions are closer than this, we renumber the whole column.
const MIN_GAP = 1e-6;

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

// One SQL statement for many rows (no N+1 loop)
async function writeKanbanPositions(
  tx: DbTx,
  rows: { id: string; pos: number }[],
) {
  if (rows.length === 0) return;
  const values = sql.join(
    rows.map((row) => sql`(${row.id}::uuid, ${row.pos}::double precision)`),
    sql`, `,
  );
  await tx.execute(
    sql`UPDATE tasks SET kanban_position = v.pos FROM (VALUES ${values}) AS v(id, pos) WHERE tasks.id = v.id`,
  );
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
  ): Promise<PublicTask[]> {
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
      .select(publicTaskColumns)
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

      const afterIdx = dto.afterTaskId
        ? column.findIndex((c) => c.id === dto.afterTaskId)
        : -1;
      const beforeIdx = dto.beforeTaskId
        ? column.findIndex((c) => c.id === dto.beforeTaskId)
        : -1;
      if (
        (dto.afterTaskId && afterIdx < 0) ||
        (dto.beforeTaskId && beforeIdx < 0)
      ) {
        return 'neighbor_invalid';
      }
      if (dto.afterTaskId && dto.beforeTaskId && afterIdx >= beforeIdx)
        return 'invalid_order';

      // Where the task goes in the column (0 = first)
      const index = dto.afterTaskId
        ? afterIdx + 1
        : dto.beforeTaskId
          ? beforeIdx
          : column.length;

      // The REAL neighbors from the database (not from the client)
      const prev: { id: string; pos: number } | undefined = column[index - 1];
      const next: { id: string; pos: number } | undefined = column[index];

      let newPos: number;
      if (prev && next && next.pos - prev.pos < MIN_GAP) {
        // No space left: renumber the column and keep a free slot for our task
        await writeKanbanPositions(
          tx,
          column.map((c, i) => ({ id: c.id, pos: i < index ? i + 1 : i + 2 })),
        );
        newPos = index + 1;
      } else if (prev && next) {
        newPos = (prev.pos + next.pos) / 2;
      } else if (prev) {
        newPos = prev.pos + 1; // last in the column
      } else if (next) {
        newPos = next.pos - 1; // first in the column (also works for negative numbers)
      } else {
        newPos = 1; // empty column
      }

      const [updated] = await tx
        .update(tasks)
        .set({ ...statusFields(dto.status, task), kanbanPosition: newPos })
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

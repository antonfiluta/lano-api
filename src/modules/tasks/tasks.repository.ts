import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, isNull, ne, sql, type SQL } from 'drizzle-orm';
import { DRIZZLE } from '../../db/db.constants.js';
import type { Db } from '../../db/db.types.js';
import {
  taskStatusEnum,
  tasks,
  type taskPriorityEnum,
} from '../../db/schema/index.js';
import type { ListTasksQueryDto } from './tasks.schemas.js';

export type TaskStatus = (typeof taskStatusEnum.enumValues)[number];
export type TaskPriority = (typeof taskPriorityEnum.enumValues)[number];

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

export interface CreateTaskValues {
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string | null;
  dueDate: string | null;
  boardId: string;
  createdById: string;
  kanbanPosition: number;
  listPosition: number;
  completedAt: Date | null;
}

export interface UpdateTaskValues {
  title?: string;
  description?: string | null;
  priority?: TaskPriority;
  assigneeId?: string | null;
  dueDate?: string | null;
  hiddenAt?: Date | null;
}

@Injectable()
export class TasksRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async create(values: CreateTaskValues): Promise<PublicTask> {
    const [task] = await this.db
      .insert(tasks)
      .values(values)
      .returning(publicTaskColumns);
    return task;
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

    return this.db
      .select(publicTaskColumns)
      .from(tasks)
      .where(and(...conditions))
      .orderBy(tasks.listPosition);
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

  async nextKanbanPosition(
    boardId: string,
    status: TaskStatus,
  ): Promise<number> {
    const [row] = await this.db
      .select({ max: sql<number | null>`max(${tasks.kanbanPosition})` })
      .from(tasks)
      .where(
        and(
          eq(tasks.boardId, boardId),
          eq(tasks.status, status),
          isNull(tasks.deletedAt),
          isNull(tasks.hiddenAt),
        ),
      );
    return (row?.max ?? 0) + 1;
  }

  async nextListPosition(boardId: string): Promise<number> {
    const [row] = await this.db
      .select({ max: sql<number | null>`max(${tasks.listPosition})` })
      .from(tasks)
      .where(and(eq(tasks.boardId, boardId), isNull(tasks.deletedAt)));
    return (row?.max ?? 0) + 1;
  }

  async changeStatus(
    boardId: string,
    taskId: string,
    newStatus: TaskStatus,
  ): Promise<PublicTask | 'same_status' | null> {
    return this.db.transaction(async (tx) => {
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
      if (task.status === newStatus) return 'same_status';

      // Дно новой колонки
      const [maxRow] = await tx
        .select({ max: sql<number | null>`max(${tasks.kanbanPosition})` })
        .from(tasks)
        .where(
          and(
            eq(tasks.boardId, boardId),
            eq(tasks.status, newStatus),
            isNull(tasks.deletedAt),
            isNull(tasks.hiddenAt),
          ),
        );
      const newPos = (maxRow?.max ?? 0) + 1;

      // status + completedAt в ОДНОМ UPDATE — иначе CHECK упадёт
      const completedAt = newStatus === 'completed' ? new Date() : null;

      const [updated] = await tx
        .update(tasks)
        .set({ status: newStatus, completedAt, kanbanPosition: newPos })
        .where(and(eq(tasks.id, taskId), eq(tasks.boardId, boardId)))
        .returning(publicTaskColumns);
      return updated;
    });
  }

  async move(
    boardId: string,
    taskId: string,
    dto: {
      status: TaskStatus;
      afterTaskId?: string | null;
      beforeTaskId?: string | null;
    },
  ): Promise<
    PublicTask | 'self_reference' | 'invalid_order' | 'neighbor_invalid' | null
  > {
    return this.db.transaction(async (tx) => {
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

      if (dto.afterTaskId === taskId || dto.beforeTaskId === taskId) {
        return 'self_reference';
      }

      // Читаем соседей (их kanbanPosition в целевой колонке)
      let afterPos: number | null = null;
      let beforePos: number | null = null;

      if (dto.afterTaskId) {
        const [row] = await tx
          .select({ pos: tasks.kanbanPosition })
          .from(tasks)
          .where(
            and(
              eq(tasks.id, dto.afterTaskId),
              eq(tasks.boardId, boardId),
              eq(tasks.status, dto.status),
              isNull(tasks.deletedAt),
              isNull(tasks.hiddenAt),
            ),
          )
          .limit(1);
        if (!row) return 'neighbor_invalid';
        afterPos = row.pos;
      }
      if (dto.beforeTaskId) {
        const [row] = await tx
          .select({ pos: tasks.kanbanPosition })
          .from(tasks)
          .where(
            and(
              eq(tasks.id, dto.beforeTaskId),
              eq(tasks.boardId, boardId),
              eq(tasks.status, dto.status),
              isNull(tasks.deletedAt),
              isNull(tasks.hiddenAt),
            ),
          )
          .limit(1);
        if (!row) return 'neighbor_invalid';
        beforePos = row.pos;
      }

      if (afterPos !== null && beforePos !== null && afterPos >= beforePos) {
        return 'invalid_order';
      }

      // Если gap слишком маленький — rebalance колонки и перечитываем соседей
      if (
        afterPos !== null &&
        beforePos !== null &&
        beforePos - afterPos < 1e-6
      ) {
        const rebalanced = await this.rebalanceColumn(tx, boardId, dto.status);
        // Находим новые позиции соседей в rebalanced массиве
        const ids = rebalanced.map((r) => r.id);
        const afterIdx = dto.afterTaskId ? ids.indexOf(dto.afterTaskId) : -1;
        const beforeIdx = dto.beforeTaskId ? ids.indexOf(dto.beforeTaskId) : -1;
        afterPos = afterIdx >= 0 ? afterIdx + 1 : null;
        beforePos = beforeIdx >= 0 ? beforeIdx + 1 : null;
      }

      // Вычисляем новую позицию
      let newPos: number;
      if (afterPos === null && beforePos === null) {
        // В конец колонки (исключая себя — если уже в этой колонке)
        const [maxRow] = await tx
          .select({ max: sql<number | null>`max(${tasks.kanbanPosition})` })
          .from(tasks)
          .where(
            and(
              eq(tasks.boardId, boardId),
              eq(tasks.status, dto.status),
              isNull(tasks.deletedAt),
              isNull(tasks.hiddenAt),
              ne(tasks.id, taskId),
            ),
          );
        newPos = (maxRow?.max ?? 0) + 1;
      } else if (afterPos === null) {
        newPos = beforePos! / 2; // в начало
      } else if (beforePos === null) {
        newPos = afterPos + 1; // после afterTask (в конец, но конкретно после него)
      } else {
        newPos = (afterPos + beforePos) / 2; // между
      }

      // completedAt — если статус меняется
      const completedAt =
        dto.status === task.status
          ? task.completedAt // не трогаем
          : dto.status === 'completed'
            ? new Date()
            : null;

      const [updated] = await tx
        .update(tasks)
        .set({ status: dto.status, kanbanPosition: newPos, completedAt })
        .where(and(eq(tasks.id, taskId), eq(tasks.boardId, boardId)))
        .returning(publicTaskColumns);
      return updated;
    });
  }

  private async rebalanceColumn(
    tx: Parameters<Parameters<typeof this.db.transaction>[0]>[0],
    boardId: string,
    status: TaskStatus,
  ): Promise<Array<{ id: string; kanbanPosition: number }>> {
    const all = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(
        and(
          eq(tasks.boardId, boardId),
          eq(tasks.status, status),
          isNull(tasks.deletedAt),
          isNull(tasks.hiddenAt),
        ),
      )
      .orderBy(asc(tasks.kanbanPosition));

    const result: Array<{ id: string; kanbanPosition: number }> = [];
    for (let i = 0; i < all.length; i++) {
      await tx
        .update(tasks)
        .set({ kanbanPosition: i + 1 })
        .where(eq(tasks.id, all[i].id));
      result.push({ id: all[i].id, kanbanPosition: i + 1 });
    }
    return result;
  }

  async stats(
    boardId: string,
  ): Promise<{ byStatus: Record<string, number>; total: number }> {
    const rows = await this.db
      .select({ status: tasks.status, count: count() })
      .from(tasks)
      .where(
        and(
          eq(tasks.boardId, boardId),
          isNull(tasks.deletedAt),
          isNull(tasks.hiddenAt),
        ),
      )
      .groupBy(tasks.status);

    const byStatus: Record<string, number> = {
      'to-do': 0,
      'in-progress': 0,
      completed: 0,
    };
    for (const row of rows) byStatus[row.status] = row.count;
    const total = Object.values(byStatus).reduce((sum, n) => sum + n, 0);
    return { byStatus, total };
  }

  async statsForUser(
    boardId: string,
    userId: string,
  ): Promise<{ byStatus: Record<string, number>; total: number }> {
    // Ровно та выборка, под которую создан tasks_credited_status_idx
    const rows = await this.db
      .select({ status: tasks.status, count: count() })
      .from(tasks)
      .where(
        and(
          eq(tasks.boardId, boardId),
          eq(tasks.creditedUserId, userId),
          isNull(tasks.deletedAt),
          isNull(tasks.hiddenAt),
        ),
      )
      .groupBy(tasks.status);

    const byStatus: Record<string, number> = {
      'to-do': 0,
      'in-progress': 0,
      completed: 0,
    };
    for (const row of rows) byStatus[row.status] = row.count;
    const total = Object.values(byStatus).reduce((sum, n) => sum + n, 0);
    return { byStatus, total };
  }
}

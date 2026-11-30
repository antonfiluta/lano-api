import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { DRIZZLE } from '../../db/db.constants.js';
import type { Db } from '../../db/db.types.js';
import {
  taskStatusEnum,
  tasks,
  type taskPriorityEnum,
} from '../../db/schema/index.js';
import type { ListTasksQueryDto } from './tasks.schemas.js';

type TaskStatus = (typeof taskStatusEnum.enumValues)[number];
type TaskPriority = (typeof taskPriorityEnum.enumValues)[number];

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
  status?: TaskStatus;
  priority?: TaskPriority;
  assigneeId?: string | null;
  dueDate?: string | null;
  hiddenAt?: Date | null;
  completedAt?: Date | null;
  kanbanPosition?: number;
  listPosition?: number;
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

  async findManyByBoard(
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
  ): Promise<PublicTask> {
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
    if (!task) {
      throw new NotFoundException({
        code: 'TASK_NOT_FOUND',
        message: 'Task not found',
      });
    }
    return task;
  }

  async softDelete(boardId: string, taskId: string): Promise<void> {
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
    if (rows.length === 0) {
      throw new NotFoundException({
        code: 'TASK_NOT_FOUND',
        message: 'Task not found',
      });
    }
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
}

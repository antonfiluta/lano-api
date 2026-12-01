import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { DRIZZLE } from '../../db/db.constants.js';
import type { Db } from '../../db/db.types.js';
import { comments, tasks, users } from '../../db/schema/index.js';

const publicCommentColumns = {
  id: comments.id,
  content: comments.content,
  taskId: comments.taskId,
  authorId: comments.authorId,
  createdAt: comments.createdAt,
  updatedAt: comments.updatedAt,
};

export type PublicComment = {
  [K in keyof typeof publicCommentColumns]: (typeof comments.$inferSelect)[K];
};

// Расширенный тип для list/findById — с автором
export type CommentWithAuthor = PublicComment & {
  authorName: string;
  authorEmail: string;
};

export interface CreateCommentValues {
  content: string;
  taskId: string;
  authorId: string;
}

@Injectable()
export class CommentsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async create(values: CreateCommentValues): Promise<PublicComment> {
    const [comment] = await this.db
      .insert(comments)
      .values(values)
      .returning(publicCommentColumns);
    return comment;
  }

  // Один JOIN: comment + task (для board scoping + активности task) + author (для display)
  async findById(
    boardId: string,
    taskId: string,
    commentId: string,
  ): Promise<CommentWithAuthor | null> {
    const [row] = await this.db
      .select({
        ...publicCommentColumns,
        authorName: users.name,
        authorEmail: users.email,
      })
      .from(comments)
      .innerJoin(tasks, eq(tasks.id, comments.taskId))
      .innerJoin(users, eq(users.id, comments.authorId))
      .where(
        and(
          eq(comments.id, commentId),
          eq(comments.taskId, taskId),
          eq(tasks.boardId, boardId),
          isNull(comments.deletedAt),
          isNull(tasks.deletedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  findManyByTask(
    boardId: string,
    taskId: string,
  ): Promise<CommentWithAuthor[]> {
    return this.db
      .select({
        ...publicCommentColumns,
        authorName: users.name,
        authorEmail: users.email,
      })
      .from(comments)
      .innerJoin(tasks, eq(tasks.id, comments.taskId))
      .innerJoin(users, eq(users.id, comments.authorId))
      .where(
        and(
          eq(comments.taskId, taskId),
          eq(tasks.boardId, boardId),
          isNull(comments.deletedAt),
          isNull(tasks.deletedAt),
        ),
      )
      .orderBy(asc(comments.createdAt));
  }

  async update(
    boardId: string,
    taskId: string,
    commentId: string,
    values: { content: string },
  ): Promise<PublicComment | null> {
    // Defense in depth: taskId в WHERE — даже если сервис ошибётся,
    // UPDATE не тронет комментарий чужой задачи.
    const [row] = await this.db
      .update(comments)
      .set(values)
      .where(
        and(
          eq(comments.id, commentId),
          eq(comments.taskId, taskId),
          isNull(comments.deletedAt),
        ),
      )
      .returning(publicCommentColumns);
    return row ?? null;
  }

  async softDelete(
    boardId: string,
    taskId: string,
    commentId: string,
  ): Promise<boolean> {
    const rows = await this.db
      .update(comments)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(comments.id, commentId),
          eq(comments.taskId, taskId),
          isNull(comments.deletedAt),
        ),
      )
      .returning({ id: comments.id });
    return rows.length === 1;
  }
}

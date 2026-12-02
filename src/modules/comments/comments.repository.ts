import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, exists, isNull } from 'drizzle-orm';
import { DRIZZLE } from '../../db/db.constants.js';
import type { Db } from '../../db/db.types.js';
import { comments, tasks, users } from '../../db/schema/index.js';

const commentColumns = {
  id: comments.id,
  content: comments.content,
  taskId: comments.taskId,
  authorId: comments.authorId,
  createdAt: comments.createdAt,
  updatedAt: comments.updatedAt,
  authorName: users.name,
  authorEmail: users.email,
};

export interface CommentWithAuthor {
  id: string;
  content: string;
  taskId: string;
  authorId: string;
  createdAt: Date;
  updatedAt: Date;
  authorName: string;
  authorEmail: string;
}

@Injectable()
export class CommentsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  // Subquery: "this task is alive and belongs to this board".
  // Every write below contains it, so the board is checked in the database too.
  private taskInBoard(boardId: string, taskId: string) {
    return this.db
      .select({ id: tasks.id })
      .from(tasks)
      .where(
        and(
          eq(tasks.id, taskId),
          eq(tasks.boardId, boardId),
          isNull(tasks.deletedAt),
        ),
      );
  }

  async create(values: {
    content: string;
    taskId: string;
    authorId: string;
  }): Promise<string> {
    const [row] = await this.db
      .insert(comments)
      .values(values)
      .returning({ id: comments.id });
    return row.id;
  }

  async findById(
    boardId: string,
    taskId: string,
    commentId: string,
  ): Promise<CommentWithAuthor | null> {
    const [row] = await this.db
      .select(commentColumns)
      .from(comments)
      .innerJoin(tasks, eq(tasks.id, comments.taskId))
      .innerJoin(users, eq(users.id, comments.authorId)) // no deletedAt filter: old comments of deleted users stay visible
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
    return (row as CommentWithAuthor | undefined) ?? null;
  }

  async findManyByTask(
    boardId: string,
    taskId: string,
  ): Promise<CommentWithAuthor[]> {
    const rows = await this.db
      .select(commentColumns)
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
      .orderBy(asc(comments.createdAt), asc(comments.id));
    return rows as CommentWithAuthor[];
  }

  // The author check is INSIDE the UPDATE: the database decides, so there is no race.
  async updateContent(
    boardId: string,
    taskId: string,
    commentId: string,
    authorId: string,
    content: string,
  ): Promise<boolean> {
    const rows = await this.db
      .update(comments)
      .set({ content })
      .where(
        and(
          eq(comments.id, commentId),
          eq(comments.taskId, taskId),
          eq(comments.authorId, authorId),
          isNull(comments.deletedAt),
          exists(this.taskInBoard(boardId, taskId)),
        ),
      )
      .returning({ id: comments.id });
    return rows.length === 1;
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
          exists(this.taskInBoard(boardId, taskId)),
        ),
      )
      .returning({ id: comments.id });
    return rows.length === 1;
  }
}

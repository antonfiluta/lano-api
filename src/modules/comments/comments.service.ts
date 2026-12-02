import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { meetsMinRole, type BoardRole } from '../boards/board-permissions.js';
import { TasksService } from '../tasks/tasks.service.js';
import {
  CommentsRepository,
  type CommentWithAuthor,
} from './comments.repository.js';
import type { CreateCommentDto, UpdateCommentDto } from './comments.schemas.js';

const commentNotFound = () =>
  new NotFoundException({
    code: 'COMMENT_NOT_FOUND',
    message: 'Comment not found',
  });

@Injectable()
export class CommentsService {
  constructor(
    private readonly comments: CommentsRepository,
    private readonly tasks: TasksService,
  ) {}

  async create(
    actorId: string,
    boardId: string,
    taskId: string,
    dto: CreateCommentDto,
  ): Promise<CommentWithAuthor> {
    await this.tasks.findOne(boardId, taskId); // 404 if the task is deleted or in another board

    const id = await this.comments.create({
      content: dto.content,
      taskId,
      authorId: actorId,
    });
    return this.getOrThrow(boardId, taskId, id);
  }

  async list(boardId: string, taskId: string): Promise<CommentWithAuthor[]> {
    await this.tasks.findOne(boardId, taskId);
    return this.comments.findManyByTask(boardId, taskId);
  }

  async update(
    actorId: string,
    boardId: string,
    taskId: string,
    commentId: string,
    dto: UpdateCommentDto,
  ): Promise<CommentWithAuthor> {
    const comment = await this.getOrThrow(boardId, taskId, commentId);
    if (comment.authorId !== actorId) {
      throw new ForbiddenException({
        code: 'NOT_AUTHOR',
        message: 'Only the author can edit this comment',
      });
    }

    // The author is checked again inside the UPDATE (race protection)
    const ok = await this.comments.updateContent(
      boardId,
      taskId,
      commentId,
      actorId,
      dto.content,
    );
    if (!ok) throw commentNotFound();
    return this.getOrThrow(boardId, taskId, commentId);
  }

  async remove(
    actorId: string,
    actorRole: BoardRole,
    boardId: string,
    taskId: string,
    commentId: string,
  ): Promise<void> {
    const comment = await this.getOrThrow(boardId, taskId, commentId);

    const isAuthor = comment.authorId === actorId;
    if (!isAuthor && !meetsMinRole(actorRole, 'comment:deleteAny')) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_ROLE',
        message: 'Only the author or a moderator can delete this comment',
      });
    }

    if (!(await this.comments.softDelete(boardId, taskId, commentId)))
      throw commentNotFound();
  }

  private async getOrThrow(
    boardId: string,
    taskId: string,
    commentId: string,
  ): Promise<CommentWithAuthor> {
    const comment = await this.comments.findById(boardId, taskId, commentId);
    if (!comment) throw commentNotFound();
    return comment;
  }
}

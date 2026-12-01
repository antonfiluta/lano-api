import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { BoardRole } from '../boards/board-permissions.js';
import { TasksService } from '../tasks/tasks.service.js';
import {
  CommentsRepository,
  type CommentWithAuthor,
  type PublicComment,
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
  ): Promise<PublicComment> {
    // Бросит 404 TASK_NOT_FOUND если task soft-deleted / не в этой доске.
    // Заменяет FK 23503 → 409 REFERENCE_ERROR менее точным, но более осмысленным ответом.
    await this.tasks.findOne(boardId, taskId);

    return this.comments.create({
      content: dto.content,
      taskId,
      authorId: actorId,
    });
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
  ): Promise<PublicComment> {
    const comment = await this.comments.findById(boardId, taskId, commentId);
    if (!comment) throw commentNotFound();

    if (comment.authorId !== actorId) {
      throw new ForbiddenException({
        code: 'NOT_AUTHOR',
        message: 'Only the author can edit this comment',
      });
    }

    const updated = await this.comments.update(boardId, taskId, commentId, {
      content: dto.content,
    });
    if (!updated) throw commentNotFound(); // race: кто-то удалил между find и update
    return updated;
  }

  async remove(
    actorId: string,
    actorRole: BoardRole,
    boardId: string,
    taskId: string,
    commentId: string,
  ): Promise<void> {
    const comment = await this.comments.findById(boardId, taskId, commentId);
    if (!comment) throw commentNotFound();

    const isAuthor = comment.authorId === actorId;
    const canModerate = actorRole === 'owner' || actorRole === 'moderator';

    if (!isAuthor && !canModerate) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_ROLE',
        message: 'Only the author or a moderator can delete this comment',
      });
    }

    const ok = await this.comments.softDelete(boardId, taskId, commentId);
    if (!ok) throw commentNotFound(); // race
  }
}

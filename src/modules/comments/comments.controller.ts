import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { uuidPipe } from '../../common/pipes/uuid.pipe.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import type { BoardRole } from '../boards/board-permissions.js';
import {
  CurrentBoardRole,
  RequireBoardAction,
} from '../boards/board-role.decorators.js';
import { BoardRoleGuard } from '../boards/board-role.guard.js';
import {
  createCommentSchema,
  updateCommentSchema,
  type CreateCommentDto,
  type UpdateCommentDto,
} from './comments.schemas.js';
import { CommentsService } from './comments.service.js';

@Controller('boards/:id/tasks/:taskId/comments')
@UseGuards(BoardRoleGuard)
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Post()
  @RequireBoardAction('comment:create')
  create(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidPipe) boardId: string,
    @Param('taskId', uuidPipe) taskId: string,
    @Body(new ZodValidationPipe(createCommentSchema)) dto: CreateCommentDto,
  ) {
    return this.comments.create(user.id, boardId, taskId, dto);
  }

  @Get()
  @RequireBoardAction('comment:read')
  list(
    @Param('id', uuidPipe) boardId: string,
    @Param('taskId', uuidPipe) taskId: string,
  ) {
    return this.comments.list(boardId, taskId);
  }

  @Patch(':commentId')
  @RequireBoardAction('comment:update')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidPipe) boardId: string,
    @Param('taskId', uuidPipe) taskId: string,
    @Param('commentId', uuidPipe) commentId: string,
    @Body(new ZodValidationPipe(updateCommentSchema)) dto: UpdateCommentDto,
  ) {
    return this.comments.update(user.id, boardId, taskId, commentId, dto);
  }

  @Delete(':commentId')
  @HttpCode(204)
  @RequireBoardAction('comment:delete')
  async remove(
    @CurrentUser() user: AuthUser,
    @CurrentBoardRole() role: BoardRole,
    @Param('id', uuidPipe) boardId: string,
    @Param('taskId', uuidPipe) taskId: string,
    @Param('commentId', uuidPipe) commentId: string,
  ): Promise<void> {
    await this.comments.remove(user.id, role, boardId, taskId, commentId);
  }
}

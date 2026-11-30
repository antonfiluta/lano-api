import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { uuidPipe } from '../../common/pipes/uuid.pipe.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { RequireBoardAction } from '../boards/board-role.decorators.js';
import { BoardRoleGuard } from '../boards/board-role.guard.js';
import {
  changeStatusSchema,
  createTaskSchema,
  listTasksQuerySchema,
  moveTaskSchema,
  setHiddenSchema,
  updateTaskSchema,
  type CreateTaskDto,
  type ListTasksQueryDto,
  type SetHiddenDto,
  type UpdateTaskDto,
  type ChangeStatusDto,
  type MoveTaskDto,
} from './tasks.schemas.js';
import { TasksService } from './tasks.service.js';

@Controller('boards/:id/tasks')
@UseGuards(BoardRoleGuard)
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Post()
  @RequireBoardAction('task:create')
  create(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidPipe) boardId: string,
    @Body(new ZodValidationPipe(createTaskSchema)) dto: CreateTaskDto,
  ) {
    return this.tasks.create(user.id, boardId, dto);
  }

  @Get()
  @RequireBoardAction('task:read')
  list(
    @Param('id', uuidPipe) boardId: string,
    @Query(new ZodValidationPipe(listTasksQuerySchema))
    filters: ListTasksQueryDto,
  ) {
    return this.tasks.list(boardId, filters);
  }

  // ─── STATIC routes MUST come before dynamic :taskId ────────

  @Get('stats')
  @RequireBoardAction('task:read')
  boardStats(@Param('id', uuidPipe) boardId: string) {
    return this.tasks.boardStats(boardId);
  }

  @Get('stats/users/:userId')
  @RequireBoardAction('task:read')
  userStats(
    @Param('id', uuidPipe) boardId: string,
    @Param('userId', uuidPipe) userId: string,
  ) {
    return this.tasks.userStats(boardId, userId);
  }

  // ─── DYNAMIC routes after static ────────────────────────────

  @Get(':taskId')
  @RequireBoardAction('task:read')
  findOne(
    @Param('id', uuidPipe) boardId: string,
    @Param('taskId', uuidPipe) taskId: string,
  ) {
    return this.tasks.findOne(boardId, taskId);
  }

  @Patch(':taskId')
  @RequireBoardAction('task:update')
  update(
    @Param('id', uuidPipe) boardId: string,
    @Param('taskId', uuidPipe) taskId: string,
    @Body(new ZodValidationPipe(updateTaskSchema)) dto: UpdateTaskDto,
  ) {
    return this.tasks.update(boardId, taskId, dto);
  }

  @Delete(':taskId')
  @HttpCode(204)
  @RequireBoardAction('task:delete')
  async remove(
    @Param('id', uuidPipe) boardId: string,
    @Param('taskId', uuidPipe) taskId: string,
  ): Promise<void> {
    await this.tasks.softDelete(boardId, taskId);
  }

  @Patch(':taskId/hidden')
  @RequireBoardAction('task:hide')
  setHidden(
    @Param('id', uuidPipe) boardId: string,
    @Param('taskId', uuidPipe) taskId: string,
    @Body(new ZodValidationPipe(setHiddenSchema)) dto: SetHiddenDto,
  ) {
    return this.tasks.setHidden(boardId, taskId, dto.hidden);
  }

  @Patch(':taskId/status')
  @RequireBoardAction('task:status')
  changeStatus(
    @Param('id', uuidPipe) boardId: string,
    @Param('taskId', uuidPipe) taskId: string,
    @Body(new ZodValidationPipe(changeStatusSchema)) dto: ChangeStatusDto,
  ) {
    return this.tasks.changeStatus(boardId, taskId, dto);
  }

  @Patch(':taskId/move')
  @RequireBoardAction('task:move')
  move(
    @Param('id', uuidPipe) boardId: string,
    @Param('taskId', uuidPipe) taskId: string,
    @Body(new ZodValidationPipe(moveTaskSchema)) dto: MoveTaskDto,
  ) {
    return this.tasks.move(boardId, taskId, dto);
  }
}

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
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import {
  BoardRoleGuard,
  RequireBoardRole,
} from '../boards/board-role.guard.js';
import {
  createTaskSchema,
  listTasksQuerySchema,
  setHiddenSchema,
  updateTaskSchema,
  type CreateTaskDto,
  type ListTasksQueryDto,
  type SetHiddenDto,
  type UpdateTaskDto,
} from './tasks.schemas.js';
import { TasksService } from './tasks.service.js';

@Controller('boards/:boardId/tasks')
@UseGuards(BoardRoleGuard)
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Post()
  @RequireBoardRole('member')
  create(
    @CurrentUser() user: AuthUser,
    @Param('boardId') boardId: string,
    @Body(new ZodValidationPipe(createTaskSchema)) dto: CreateTaskDto,
  ) {
    return this.tasks.create(user.id, boardId, dto);
  }

  @Get()
  @RequireBoardRole('member')
  list(
    @Param('boardId') boardId: string,
    @Query(new ZodValidationPipe(listTasksQuerySchema))
    filters: ListTasksQueryDto,
  ) {
    return this.tasks.list(boardId, filters);
  }

  @Get(':taskId')
  @RequireBoardRole('member')
  findOne(@Param('boardId') boardId: string, @Param('taskId') taskId: string) {
    return this.tasks.findOne(boardId, taskId);
  }

  @Patch(':taskId')
  @RequireBoardRole('member')
  update(
    @Param('boardId') boardId: string,
    @Param('taskId') taskId: string,
    @Body(new ZodValidationPipe(updateTaskSchema)) dto: UpdateTaskDto,
  ) {
    return this.tasks.update(boardId, taskId, dto);
  }

  @Patch(':taskId/hidden')
  @RequireBoardRole('moderator')
  setHidden(
    @Param('boardId') boardId: string,
    @Param('taskId') taskId: string,
    @Body(new ZodValidationPipe(setHiddenSchema)) dto: SetHiddenDto,
  ) {
    return this.tasks.setHidden(boardId, taskId, dto.hidden);
  }

  @Delete(':taskId')
  @HttpCode(204)
  @RequireBoardRole('member')
  async remove(
    @Param('boardId') boardId: string,
    @Param('taskId') taskId: string,
  ): Promise<void> {
    await this.tasks.softDelete(boardId, taskId);
  }
}

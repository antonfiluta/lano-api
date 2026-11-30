import { BadRequestException, Injectable } from '@nestjs/common';
import { BoardPermissionsService } from '../boards/board-permissions.service.js';
import { TasksRepository, type PublicTask } from './tasks.repository.js';
import type {
  CreateTaskDto,
  ListTasksQueryDto,
  UpdateTaskDto,
} from './tasks.schemas.js';

@Injectable()
export class TasksService {
  constructor(
    private readonly tasks: TasksRepository,
    private readonly perms: BoardPermissionsService,
  ) {}

  async create(
    userId: string,
    boardId: string,
    dto: CreateTaskDto,
  ): Promise<PublicTask> {
    if (dto.assigneeId) {
      // Проверяем, что assignee — член доски. Иначе задача будет «навечно» привязана к пользователю без доступа.
      const role = await this.perms.getRole(dto.assigneeId, boardId);
      if (!role) {
        throw new BadRequestException({
          code: 'ASSIGNEE_NOT_MEMBER',
          message: 'Assignee must be a member of the board',
        });
      }
    }

    const [kanbanPosition, listPosition] = await Promise.all([
      this.tasks.nextKanbanPosition(boardId, dto.status),
      this.tasks.nextListPosition(boardId),
    ]);

    return this.tasks.create({
      title: dto.title,
      description: dto.description ?? null,
      status: dto.status,
      priority: dto.priority,
      assigneeId: dto.assigneeId ?? null,
      dueDate: dto.dueDate ?? null,
      boardId,
      createdById: userId,
      kanbanPosition,
      listPosition,
      // Если создаём сразу completed — ставим completedAt = now(), чтобы CHECK не упал.
      completedAt: dto.status === 'completed' ? new Date() : null,
    });
  }

  list(boardId: string, filters: ListTasksQueryDto): Promise<PublicTask[]> {
    return this.tasks.findManyByBoard(boardId, filters);
  }

  async findOne(boardId: string, taskId: string): Promise<PublicTask> {
    const task = await this.tasks.findById(boardId, taskId);
    if (!task) {
      throw new BadRequestException({
        code: 'TASK_NOT_FOUND',
        message: 'Task not found',
      });
    }
    return task;
  }

  async update(
    boardId: string,
    taskId: string,
    dto: UpdateTaskDto,
  ): Promise<PublicTask> {
    if (dto.assigneeId !== undefined && dto.assigneeId !== null) {
      const role = await this.perms.getRole(dto.assigneeId, boardId);
      if (!role) {
        throw new BadRequestException({
          code: 'ASSIGNEE_NOT_MEMBER',
          message: 'Assignee must be a member of the board',
        });
      }
    }
    return this.tasks.update(boardId, taskId, dto);
  }

  softDelete(boardId: string, taskId: string): Promise<void> {
    return this.tasks.softDelete(boardId, taskId);
  }

  async setHidden(
    boardId: string,
    taskId: string,
    hidden: boolean,
  ): Promise<PublicTask> {
    if (hidden) {
      // CHECK разрешает скрывать только to-do и completed. Для понятной ошибки — проверяем явно.
      const task = await this.findOne(boardId, taskId);
      if (task.status === 'in-progress') {
        throw new BadRequestException({
          code: 'CANNOT_HIDE_IN_PROGRESS',
          message: 'Cannot hide a task that is in progress',
        });
      }
    }
    return this.tasks.update(boardId, taskId, {
      hiddenAt: hidden ? new Date() : null,
    });
  }
}

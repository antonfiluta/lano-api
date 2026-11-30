import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BoardPermissionsService } from '../boards/board-permissions.service.js';
import { TasksRepository, type PublicTask } from './tasks.repository.js';
import type {
  CreateTaskDto,
  ListTasksQueryDto,
  UpdateTaskDto,
} from './tasks.schemas.js';

const taskNotFound = () =>
  new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });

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
      completedAt: dto.status === 'completed' ? new Date() : null,
    });
  }

  list(boardId: string, filters: ListTasksQueryDto): Promise<PublicTask[]> {
    return this.tasks.findManyByBoard(boardId, filters);
  }

  async findOne(boardId: string, taskId: string): Promise<PublicTask> {
    const task = await this.tasks.findById(boardId, taskId);
    if (!task) throw taskNotFound();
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

    const task = await this.tasks.update(boardId, taskId, dto);
    if (!task) throw taskNotFound();
    return task;
  }

  async softDelete(boardId: string, taskId: string): Promise<void> {
    if (!(await this.tasks.softDelete(boardId, taskId))) throw taskNotFound();
  }

  async setHidden(
    boardId: string,
    taskId: string,
    hidden: boolean,
  ): Promise<PublicTask> {
    if (hidden) {
      const task = await this.findOne(boardId, taskId);
      if (task.status === 'in-progress') {
        throw new BadRequestException({
          code: 'CANNOT_HIDE_IN_PROGRESS',
          message: 'Cannot hide a task that is in progress',
        });
      }
    }
    const task = await this.tasks.update(boardId, taskId, {
      hiddenAt: hidden ? new Date() : null,
    });
    if (!task) throw taskNotFound();
    return task;
  }
}

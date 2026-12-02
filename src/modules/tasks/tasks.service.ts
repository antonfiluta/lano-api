import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BoardPermissionsService } from '../boards/board-permissions.service.js';
import {
  TaskListItem,
  TasksRepository,
  type PublicTask,
  type StatusCounts,
} from './tasks.repository.js';
import type {
  CreateTaskDto,
  ListTasksQueryDto,
  MoveInListDto,
  MoveTaskDto,
  UpdateTaskDto,
} from './tasks.schemas.js';
import { MoveError } from './tasks.types.js';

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
    if (dto.assigneeId)
      await this.assertAssigneeIsMember(boardId, dto.assigneeId);

    const task = await this.tasks.create({
      title: dto.title,
      description: dto.description ?? null,
      status: dto.status,
      priority: dto.priority,
      assigneeId: dto.assigneeId ?? null,
      dueDate: dto.dueDate ?? null,
      boardId,
      createdById: userId,
    });
    if (!task) {
      throw new NotFoundException({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found',
      });
    }
    return task;
  }

  list(boardId: string, filters: ListTasksQueryDto): Promise<TaskListItem[]> {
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
    if (dto.assigneeId)
      await this.assertAssigneeIsMember(boardId, dto.assigneeId);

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
      const current = await this.findOne(boardId, taskId);
      if (current.status === 'in-progress') {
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

  async move(
    boardId: string,
    taskId: string,
    dto: MoveTaskDto,
  ): Promise<PublicTask> {
    return this.unwrapMove(await this.tasks.move(boardId, taskId, dto));
  }

  async moveInList(
    boardId: string,
    taskId: string,
    dto: MoveInListDto,
  ): Promise<PublicTask> {
    return this.unwrapMove(await this.tasks.moveInList(boardId, taskId, dto));
  }

  // The repository returns codes, only the service decides the HTTP error
  private unwrapMove(result: PublicTask | MoveError | null): PublicTask {
    if (result === null) throw taskNotFound();
    if (result === 'self_reference') {
      throw new BadRequestException({
        code: 'SELF_REFERENCE',
        message: 'afterTaskId and beforeTaskId cannot be the task itself',
      });
    }
    if (result === 'invalid_order') {
      throw new BadRequestException({
        code: 'INVALID_ORDER',
        message: 'afterTask must come before beforeTask',
      });
    }
    if (result === 'neighbor_invalid') {
      throw new BadRequestException({
        code: 'NEIGHBOR_INVALID',
        message: 'Neighbor task does not exist in the target list',
      });
    }
    return result;
  }

  boardStats(boardId: string): Promise<StatusCounts> {
    return this.tasks.statusCounts(boardId);
  }

  async userStats(boardId: string, userId: string): Promise<StatusCounts> {
    // Only members of THIS board. A random uuid and a non-member look the same: 404.
    if (!(await this.perms.getRole(userId, boardId))) {
      throw new NotFoundException({
        code: 'MEMBER_NOT_FOUND',
        message: 'Member not found',
      });
    }
    return this.tasks.statusCounts(boardId, userId);
  }

  private async assertAssigneeIsMember(
    boardId: string,
    assigneeId: string,
  ): Promise<void> {
    if (!(await this.perms.getRole(assigneeId, boardId))) {
      throw new BadRequestException({
        code: 'ASSIGNEE_NOT_MEMBER',
        message: 'Assignee must be a member of the board',
      });
    }
  }
}

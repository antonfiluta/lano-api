import { Module } from '@nestjs/common';
import { BoardsModule } from '../boards/boards.module.js';
import { TasksController } from './tasks.controller.js';
import { TasksRepository } from './tasks.repository.js';
import { TasksService } from './tasks.service.js';
import { UsersModule } from '../users/users.module.js';

@Module({
  imports: [BoardsModule, UsersModule],
  controllers: [TasksController],
  providers: [TasksRepository, TasksService],
})
export class TasksModule {}

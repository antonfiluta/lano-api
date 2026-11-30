import { Module } from '@nestjs/common';
import { BoardPermissionsService } from './board-permissions.service.js';
import { BoardRoleGuard } from './board-role.guard.js';
import { BoardsController } from './boards.controller.js';
import { BoardsRepository } from './boards.repository.js';
import { BoardsService } from './boards.service.js';
import { UsersModule } from '../users/users.module.js';

@Module({
  imports: [UsersModule],
  controllers: [BoardsController],
  providers: [
    BoardsRepository,
    BoardsService,
    BoardPermissionsService,
    BoardRoleGuard,
  ],
  exports: [BoardPermissionsService, BoardRoleGuard],
})
export class BoardsModule {}

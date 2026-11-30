import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { z } from 'zod';
import type { BoardAction } from './board-permissions.js';
import { BoardPermissionsService } from './board-permissions.service.js';
import {
  BOARD_ACTION_KEY,
  type BoardRequest,
} from './board-role.decorators.js';

@Injectable()
export class BoardRoleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly perms: BoardPermissionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const action = this.reflector.get<BoardAction | undefined>(
      BOARD_ACTION_KEY,
      context.getHandler(),
    );
    if (!action) return true;

    const request = context.switchToHttp().getRequest<BoardRequest>();
    if (!request.user) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Not authenticated',
      });
    }

    const parsed = z.uuid().safeParse(request.params?.id);
    if (!parsed.success) {
      throw new NotFoundException({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found',
      });
    }

    request.boardRole = await this.perms.assertCan(
      request.user.id,
      parsed.data,
      action,
    );
    return true;
  }
}

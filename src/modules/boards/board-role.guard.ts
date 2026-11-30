import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthedRequest } from '../../common/types/auth-user.js';
import {
  BoardPermissionsService,
  type BoardRole,
} from './board-permissions.service.js';

export const BOARD_ROLE_KEY = 'board-role';
export const RequireBoardRole = (role: BoardRole) =>
  SetMetadata(BOARD_ROLE_KEY, role);

@Injectable()
export class BoardRoleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly perms: BoardPermissionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.get<BoardRole | undefined>(
      BOARD_ROLE_KEY,
      context.getHandler(),
    );
    // Маршрут без @RequireBoardRole (POST /boards, GET /boards) — пропускаем.
    if (!required) return true;

    const request = context.switchToHttp().getRequest<AuthedRequest>();

    const rawId = request.params?.id;
    const boardId = Array.isArray(rawId) ? rawId[0] : rawId;

    if (!boardId) {
      throw new NotFoundException({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found',
      });
    }
    if (!request.user) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Not authenticated',
      });
    }

    await this.perms.assertAtLeast(request.user.id, boardId, required);
    return true;
  }
}

import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { AuthedRequest } from '../../common/types/auth-user.js';
import type { BoardAction, BoardRole } from './board-permissions.js';

export const BOARD_ACTION_KEY = 'board-action';
export const RequireBoardAction = (action: BoardAction) =>
  SetMetadata(BOARD_ACTION_KEY, action);

export type BoardRequest = AuthedRequest & { boardRole?: BoardRole };

export const CurrentBoardRole = createParamDecorator(
  (_data: unknown, context: ExecutionContext): BoardRole => {
    const request = context.switchToHttp().getRequest<BoardRequest>();
    if (!request.boardRole)
      throw new Error('BoardRoleGuard did not run for this route');
    return request.boardRole;
  },
);

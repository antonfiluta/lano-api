import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BoardsRepository, type PublicBoard } from './boards.repository.js';
import type {
  AddMemberDto,
  ChangeRoleDto,
  CreateBoardDto,
  SetFavoriteDto,
  TransferOwnershipDto,
  UpdateBoardDto,
} from './boards.schemas.js';
import {
  BoardPermissionsService,
  ROLE_LEVEL,
} from './board-permissions.service.js';

@Injectable()
export class BoardsService {
  constructor(
    private readonly boards: BoardsRepository,
    private readonly perms: BoardPermissionsService,
  ) {}

  create(userId: string, dto: CreateBoardDto): Promise<PublicBoard> {
    return this.boards.createWithOwner(
      {
        title: dto.title ?? 'New Board',
        description: dto.description ?? '',
      },
      userId,
    );
  }

  listMine(userId: string) {
    return this.boards.findManyByUser(userId);
  }

  async findOne(id: string): Promise<PublicBoard> {
    const board = await this.boards.findById(id);
    if (!board) {
      const { NotFoundException } = await import('@nestjs/common');
      throw new NotFoundException({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found',
      });
    }
    return board;
  }

  update(id: string, dto: UpdateBoardDto): Promise<PublicBoard> {
    return this.boards.update(id, dto);
  }

  remove(id: string): Promise<void> {
    return this.boards.softDelete(id);
  }

  listMembers(boardId: string) {
    return this.boards.listMembers(boardId);
  }

  addMember(boardId: string, dto: AddMemberDto) {
    return this.boards.addMember(boardId, dto.userId, dto.role);
  }

  async removeMember(
    actorId: string,
    boardId: string,
    targetUserId: string,
  ): Promise<void> {
    const actorRole = await this.perms.getRole(actorId, boardId);
    if (!actorRole) {
      throw new NotFoundException({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found',
      });
    }

    if (actorId === targetUserId) {
      if (actorRole === 'owner') {
        throw new BadRequestException({
          code: 'OWNER_MUST_TRANSFER',
          message: 'Transfer ownership before leaving the board',
        });
      }
    } else {
      if (ROLE_LEVEL[actorRole] < ROLE_LEVEL.moderator) {
        throw new ForbiddenException({
          code: 'FORBIDDEN_ROLE',
          message: 'Requires moderator or higher',
        });
      }
      const targetRole = await this.perms.getRole(targetUserId, boardId);
      if (!targetRole) {
        throw new NotFoundException({
          code: 'MEMBER_NOT_FOUND',
          message: 'Member not found',
        });
      }
      if (ROLE_LEVEL[targetRole] >= ROLE_LEVEL[actorRole]) {
        throw new ForbiddenException({
          code: 'CANNOT_REMOVE_HIGHER_ROLE',
          message: 'Cannot remove a member with equal or higher role',
        });
      }
    }

    await this.boards.removeMember(boardId, targetUserId);
  }

  changeRole(boardId: string, userId: string, dto: ChangeRoleDto) {
    return this.boards.changeRole(boardId, userId, dto.role);
  }

  transferOwnership(
    actorId: string,
    boardId: string,
    dto: TransferOwnershipDto,
  ) {
    return this.boards.transferOwnership(boardId, actorId, dto.userId);
  }

  setFavorite(actorId: string, boardId: string, dto: SetFavoriteDto) {
    return this.boards.setFavorite(boardId, actorId, dto.isFavorite);
  }
}

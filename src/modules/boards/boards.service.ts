import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UsersRepository } from '../users/users.repository.js';
import { can, type BoardRole } from './board-permissions.js';
import { BoardPermissionsService } from './board-permissions.service.js';
import {
  BoardsRepository,
  type BoardWithRole,
  type PublicBoard,
} from './boards.repository.js';
import type {
  AddMemberDto,
  ChangeRoleDto,
  CreateBoardDto,
  SetFavoriteDto,
  TransferOwnershipDto,
  UpdateBoardDto,
} from './boards.schemas.js';

const boardNotFound = () =>
  new NotFoundException({
    code: 'BOARD_NOT_FOUND',
    message: 'Board not found',
  });
const memberNotFound = () =>
  new NotFoundException({
    code: 'MEMBER_NOT_FOUND',
    message: 'Member not found',
  });

@Injectable()
export class BoardsService {
  constructor(
    private readonly boards: BoardsRepository,
    private readonly users: UsersRepository,
    private readonly perms: BoardPermissionsService,
  ) {}

  create(userId: string, dto: CreateBoardDto): Promise<BoardWithRole> {
    return this.boards.createWithOwner(
      { title: dto.title ?? 'New Board', description: dto.description ?? '' },
      userId,
    );
  }

  listMine(userId: string): Promise<BoardWithRole[]> {
    return this.boards.findManyByUser(userId);
  }

  async findOne(id: string): Promise<PublicBoard> {
    const board = await this.boards.findById(id);
    if (!board) throw boardNotFound();
    return board;
  }

  async update(id: string, dto: UpdateBoardDto): Promise<PublicBoard> {
    const board = await this.boards.update(id, dto);
    if (!board) throw boardNotFound();
    return board;
  }

  async remove(id: string): Promise<void> {
    if (!(await this.boards.softDelete(id))) throw boardNotFound();
  }

  listMembers(boardId: string) {
    return this.boards.listMembers(boardId);
  }

  async addMember(boardId: string, dto: AddMemberDto) {
    const user = await this.users.findByEmail(dto.email); // also hides soft-deleted users
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'No user with this email',
      });
    }
    // Duplicate member -> Postgres 23505 -> the filter returns 409
    const member = await this.boards.addMember(boardId, user.id, 'member');

    // Same shape as GET /members, so the UI can add it to the list directly
    return {
      ...member,
      name: user.name,
      email: user.email,
      occupation: user.occupation,
    };
  }

  async removeMember(
    actorId: string,
    actorRole: BoardRole,
    boardId: string,
    targetUserId: string,
  ): Promise<void> {
    if (actorId === targetUserId) {
      // leaving the board
      if (actorRole === 'owner') {
        throw new BadRequestException({
          code: 'OWNER_MUST_TRANSFER',
          message: 'Transfer ownership before leaving the board',
        });
      }
    } else {
      const targetRole = await this.perms.getRole(targetUserId, boardId);
      if (!targetRole) throw memberNotFound();
      if (!can(actorRole, 'member:remove', { targetRole })) {
        throw new ForbiddenException({
          code: 'FORBIDDEN_ROLE',
          message: 'You cannot remove this member',
        });
      }
    }

    if (!(await this.boards.removeMember(boardId, targetUserId)))
      throw memberNotFound();
  }

  async changeRole(boardId: string, userId: string, dto: ChangeRoleDto) {
    const result = await this.boards.changeRole(boardId, userId, dto.role);
    if (result === 'not_found') throw memberNotFound();
    if (result === 'is_owner') {
      throw new ForbiddenException({
        code: 'CANNOT_CHANGE_OWNER_ROLE',
        message: 'Use transfer-ownership to change the owner',
      });
    }
    return { userId, role: dto.role };
  }

  async transferOwnership(
    actorId: string,
    boardId: string,
    dto: TransferOwnershipDto,
  ): Promise<void> {
    if (actorId === dto.userId) {
      throw new BadRequestException({
        code: 'ALREADY_OWNER',
        message: 'You are already the owner',
      });
    }
    const result = await this.boards.transferOwnership(
      boardId,
      actorId,
      dto.userId,
    );
    if (result === 'target_not_member') {
      throw new BadRequestException({
        code: 'USER_NOT_MEMBER',
        message: 'Target user must already be a member of this board',
      });
    }
    if (result === 'not_owner') {
      throw new ForbiddenException({
        code: 'FORBIDDEN_ROLE',
        message: 'You are not the owner anymore',
      });
    }
  }

  async setFavorite(actorId: string, boardId: string, dto: SetFavoriteDto) {
    if (!(await this.boards.setFavorite(boardId, actorId, dto.isFavorite)))
      throw memberNotFound();
    return { isFavorite: dto.isFavorite };
  }
}

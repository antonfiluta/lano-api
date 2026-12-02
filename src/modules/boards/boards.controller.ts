import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { uuidPipe } from '../../common/pipes/uuid.pipe.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import type { BoardRole } from './board-permissions.js';
import {
  CurrentBoardRole,
  RequireBoardAction,
} from './board-role.decorators.js';
import { BoardRoleGuard } from './board-role.guard.js';
import {
  addMemberSchema,
  changeRoleSchema,
  createBoardSchema,
  setFavoriteSchema,
  transferOwnershipSchema,
  updateBoardSchema,
  type AddMemberDto,
  type ChangeRoleDto,
  type CreateBoardDto,
  type SetFavoriteDto,
  type TransferOwnershipDto,
  type UpdateBoardDto,
} from './boards.schemas.js';
import { BoardsService } from './boards.service.js';
import { Throttle } from '@nestjs/throttler';

@Controller('boards')
@UseGuards(BoardRoleGuard)
export class BoardsController {
  constructor(private readonly boards: BoardsService) {}

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createBoardSchema)) dto: CreateBoardDto,
  ) {
    return this.boards.create(user.id, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.boards.listMine(user.id);
  }

  @Get(':id')
  @RequireBoardAction('board:read')
  findOne(@Param('id', uuidPipe) id: string) {
    return this.boards.findOne(id);
  }

  @Patch(':id')
  @RequireBoardAction('board:update')
  update(
    @Param('id', uuidPipe) id: string,
    @Body(new ZodValidationPipe(updateBoardSchema)) dto: UpdateBoardDto,
  ) {
    return this.boards.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequireBoardAction('board:delete')
  remove(@Param('id', uuidPipe) id: string): Promise<void> {
    return this.boards.remove(id);
  }

  @Get(':id/members')
  @RequireBoardAction('board:read')
  listMembers(@Param('id', uuidPipe) id: string) {
    return this.boards.listMembers(id);
  }

  @Post(':id/members')
  @RequireBoardAction('member:invite')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  addMember(
    @Param('id', uuidPipe) id: string,
    @Body(new ZodValidationPipe(addMemberSchema)) dto: AddMemberDto,
  ) {
    return this.boards.addMember(id, dto);
  }

  @Patch(':id/members/:userId/role')
  @RequireBoardAction('member:changeRole')
  changeRole(
    @Param('id', uuidPipe) id: string,
    @Param('userId', uuidPipe) userId: string,
    @Body(new ZodValidationPipe(changeRoleSchema)) dto: ChangeRoleDto,
  ) {
    return this.boards.changeRole(id, userId, dto);
  }

  // Any member may call it (leaving the board). The service checks who removes whom.
  @Delete(':id/members/:userId')
  @HttpCode(204)
  @RequireBoardAction('board:read')
  removeMember(
    @CurrentUser() user: AuthUser,
    @CurrentBoardRole() role: BoardRole,
    @Param('id', uuidPipe) id: string,
    @Param('userId', uuidPipe) userId: string,
  ): Promise<void> {
    return this.boards.removeMember(user.id, role, id, userId);
  }

  @Post(':id/transfer-ownership')
  @HttpCode(204)
  @RequireBoardAction('board:transferOwnership')
  transferOwnership(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidPipe) id: string,
    @Body(new ZodValidationPipe(transferOwnershipSchema))
    dto: TransferOwnershipDto,
  ): Promise<void> {
    return this.boards.transferOwnership(user.id, id, dto);
  }

  @Patch(':id/favorite')
  @RequireBoardAction('board:read')
  setFavorite(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidPipe) id: string,
    @Body(new ZodValidationPipe(setFavoriteSchema)) dto: SetFavoriteDto,
  ) {
    return this.boards.setFavorite(user.id, id, dto);
  }
}

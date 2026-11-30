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
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { BoardRoleGuard, RequireBoardRole } from './board-role.guard.js';
import { BoardsService } from './boards.service.js';
import {
  addMemberSchema,
  changeRoleSchema,
  createBoardSchema,
  updateBoardSchema,
  transferOwnershipSchema,
  setFavoriteSchema,
  type ChangeRoleDto,
  type UpdateBoardDto,
  type CreateBoardDto,
  type AddMemberDto,
  type TransferOwnershipDto,
  type SetFavoriteDto,
} from './boards.schemas.js';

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
  @RequireBoardRole('member')
  findOne(@Param('id') id: string) {
    return this.boards.findOne(id);
  }

  @Patch(':id')
  @RequireBoardRole('moderator')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateBoardSchema)) dto: UpdateBoardDto,
  ) {
    return this.boards.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequireBoardRole('owner')
  async remove(@Param('id') id: string): Promise<void> {
    await this.boards.remove(id);
  }

  @Get(':id/members')
  @RequireBoardRole('member')
  listMembers(@Param('id') id: string) {
    return this.boards.listMembers(id);
  }

  @Post(':id/members')
  @RequireBoardRole('moderator')
  addMember(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addMemberSchema)) dto: AddMemberDto,
  ) {
    return this.boards.addMember(id, dto);
  }

  @Patch(':id/members/:userId/role')
  @RequireBoardRole('owner')
  changeRole(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(changeRoleSchema)) dto: ChangeRoleDto,
  ) {
    return this.boards.changeRole(id, userId, dto);
  }

  @Delete(':id/members/:userId')
  @HttpCode(204)
  @RequireBoardRole('member')
  async removeMember(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ): Promise<void> {
    await this.boards.removeMember(user.id, id, userId);
  }

  @Post(':id/transfer-ownership')
  @HttpCode(204)
  @RequireBoardRole('owner')
  async transferOwnership(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(transferOwnershipSchema))
    dto: TransferOwnershipDto,
  ): Promise<void> {
    await this.boards.transferOwnership(user.id, id, dto);
  }

  @Patch(':id/favorite')
  @RequireBoardRole('member')
  setFavorite(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(setFavoriteSchema)) dto: SetFavoriteDto,
  ) {
    return this.boards.setFavorite(user.id, id, dto);
  }
}

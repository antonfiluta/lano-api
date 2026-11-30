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
  createBoardSchema,
  updateBoardSchema,
  type CreateBoardDto,
  type UpdateBoardDto,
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
}

import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { uuidPipe } from '../../common/pipes/uuid.pipe.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { RequireBoardAction } from '../boards/board-role.decorators.js';
import { BoardRoleGuard } from '../boards/board-role.guard.js';
import {
  dashboardQuerySchema,
  insightsQuerySchema,
  todayQuerySchema,
  type DashboardQueryDto,
  type InsightsQueryDto,
  type TodayQueryDto,
} from './dashboard.schemas.js';
import { DashboardService } from './dashboard.service.js';

@Controller('dashboard')
@UseGuards(BoardRoleGuard)
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('stats')
  stats(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(dashboardQuerySchema))
    query: DashboardQueryDto,
  ) {
    return this.dashboard.getStats(user.id, query);
  }

  @Get('insights')
  insights(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(insightsQuerySchema)) query: InsightsQueryDto,
  ) {
    return this.dashboard.getInsights(user.id, query);
  }

  @Get('focus')
  focus(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(todayQuerySchema)) query: TodayQueryDto,
  ) {
    return this.dashboard.getFocus(user.id, query);
  }

  // Board-wide, so the guard checks that the caller is a member of this board
  @Get('boards/:id/workload')
  @RequireBoardAction('board:read')
  workload(
    @Param('id', uuidPipe) boardId: string,
    @Query(new ZodValidationPipe(todayQuerySchema)) query: TodayQueryDto,
  ) {
    return this.dashboard.getWorkload(boardId, query);
  }
}

import { Injectable } from '@nestjs/common';
import { DashboardRepository } from './dashboard.repository.js';
import type { DashboardQueryDto } from './dashboard.schemas.js';

@Injectable()
export class DashboardService {
  constructor(private readonly repo: DashboardRepository) {}

  async getStats(userId: string, query: DashboardQueryDto) {
    const today = query.today ?? new Date().toISOString().slice(0, 10); // UTC fallback
    const rows = await this.repo.findBoardRows(userId, today);

    let total = 0;
    let completed = 0;
    let overdue = 0;

    const boards = rows.map(
      ({ myTaskCount, myCompletedCount, myOverdueCount, ...board }) => {
        total += myTaskCount;
        completed += myCompletedCount;
        overdue += myOverdueCount;
        return {
          ...board,
          progress:
            board.taskCount === 0
              ? 0
              : Math.round((board.completedCount / board.taskCount) * 100),
        };
      },
    );

    return {
      stats: { total, active: total - completed, completed, overdue }, // my tasks
      boards, // board-wide counts
    };
  }
}

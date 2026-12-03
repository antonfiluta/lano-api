import { Injectable } from '@nestjs/common';
import { shiftIsoDate } from '../../common/utils/iso-date.js';
import type { TaskPriority, TaskStatus } from '../tasks/tasks.types.js';
import { computeStreaks, sumDays } from './dashboard-metrics.js';
import { DashboardRepository } from './dashboard.repository.js';
import type {
  DashboardQueryDto,
  InsightsQueryDto,
  TodayQueryDto,
} from './dashboard.schemas.js';

const CHART_DAYS = 30;
const STREAK_WINDOW_DAYS = 365;
const FOCUS_DAYS = 7;
const FOCUS_LIMIT = 100; // per group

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

  async getInsights(userId: string, { today, timeZone }: InsightsQueryDto) {
    // one day more than needed: the exact limit is applied below, in local days
    const since = new Date(
      `${shiftIsoDate(today, -STREAK_WINDOW_DAYS)}T00:00:00Z`,
    );

    const [rows, distribution] = await Promise.all([
      this.repo.completedByDay(userId, since, timeZone),
      this.repo.distribution(userId),
    ]);

    const counts = new Map(
      rows.map((row): [string, number] => [row.day, row.count]),
    );

    const days = Array.from({ length: CHART_DAYS }, (_, index) => {
      const date = shiftIsoDate(today, index - (CHART_DAYS - 1));
      return { date, completed: counts.get(date) ?? 0 };
    });

    const byStatus: Record<TaskStatus, number> = {
      'to-do': 0,
      'in-progress': 0,
      completed: 0,
    };
    const byPriority: Record<TaskPriority, number> = {
      low: 0,
      medium: 0,
      high: 0,
    };
    for (const row of distribution) {
      byStatus[row.status] += row.count;
      if (row.status !== 'completed') byPriority[row.priority] += row.count; // open tasks only
    }

    const activeDays = rows
      .filter((row) => row.count > 0 && row.day <= today)
      .map((row) => row.day);

    return {
      days,
      byStatus,
      byPriority,
      week: {
        current: sumDays(counts, today, -6, 0),
        previous: sumDays(counts, today, -13, -7),
      },
      streak: computeStreaks(activeDays, today),
    };
  }

  async getFocus(userId: string, { today }: TodayQueryDto) {
    const rows = await this.repo.focusTasks(
      userId,
      shiftIsoDate(today, FOCUS_DAYS),
    );

    const focus = { overdue: [], today: [], upcoming: [] } as Record<
      'overdue' | 'today' | 'upcoming',
      Array<Omit<(typeof rows)[number], 'dueDate'> & { dueDate: string }>
    >;

    for (const { dueDate, ...task } of rows) {
      if (!dueDate) continue;
      const group =
        dueDate < today ? 'overdue' : dueDate === today ? 'today' : 'upcoming';
      if (focus[group].length < FOCUS_LIMIT)
        focus[group].push({ ...task, dueDate });
    }
    return focus;
  }

  async getWorkload(boardId: string, { today }: TodayQueryDto) {
    const rows = await this.repo.workload(boardId, today);
    return [...rows].sort(
      (a, b) => b.open - a.open || a.name.localeCompare(b.name),
    );
  }
}

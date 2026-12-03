import { z } from 'zod';

const isoDate = z.iso.date();

function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// The client's local date, for "overdue" (the server date is UTC)
export const dashboardQuerySchema = z
  .object({ today: isoDate.optional() })
  .strict();

export const todayQuerySchema = z.object({ today: isoDate }).strict();

export const insightsQuerySchema = z
  .object({
    today: isoDate,
    timeZone: z
      .string()
      .min(1)
      .max(64)
      .refine(isValidTimeZone, { message: 'Invalid time zone' }),
  })
  .strict();

export type DashboardQueryDto = z.infer<typeof dashboardQuerySchema>;
export type TodayQueryDto = z.infer<typeof todayQuerySchema>;
export type InsightsQueryDto = z.infer<typeof insightsQuerySchema>;

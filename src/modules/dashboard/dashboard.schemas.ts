import { z } from 'zod';

export const dashboardQuerySchema = z
  .object({ today: z.iso.date().optional() })
  .strict();

export type DashboardQueryDto = z.infer<typeof dashboardQuerySchema>;

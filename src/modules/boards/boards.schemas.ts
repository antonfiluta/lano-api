import { z } from 'zod';

export const createBoardSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    description: z.string().trim().max(10000).optional(),
  })
  .strict();

export const updateBoardSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    icon: z.string().trim().min(1).max(255).optional(),
    description: z.string().max(10000).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type CreateBoardDto = z.infer<typeof createBoardSchema>;
export type UpdateBoardDto = z.infer<typeof updateBoardSchema>;

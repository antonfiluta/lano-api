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

export const addMemberSchema = z
  .object({
    userId: z.uuid(),
    // owner назначается только через transfer-ownership, не здесь
    role: z.enum(['moderator', 'member']).default('member'),
  })
  .strict();

export const changeRoleSchema = z
  .object({
    role: z.enum(['moderator', 'member']),
  })
  .strict();

export const transferOwnershipSchema = z
  .object({
    userId: z.uuid(),
  })
  .strict();

export const setFavoriteSchema = z
  .object({
    isFavorite: z.boolean(),
  })
  .strict();

export type CreateBoardDto = z.infer<typeof createBoardSchema>;
export type UpdateBoardDto = z.infer<typeof updateBoardSchema>;
export type AddMemberDto = z.infer<typeof addMemberSchema>;
export type ChangeRoleDto = z.infer<typeof changeRoleSchema>;
export type TransferOwnershipDto = z.infer<typeof transferOwnershipSchema>;
export type SetFavoriteDto = z.infer<typeof setFavoriteSchema>;

import { z } from 'zod';
import { emailSchema } from '../../common/schemas/email.schema.js';

const title = z.string().trim().min(1).max(255);
const description = z.string().trim().max(10000);
const icon = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{1,64}$/, 'Invalid icon name');

export const createBoardSchema = z
  .object({ title: title.optional(), description: description.optional() })
  .strict();

export const updateBoardSchema = z
  .object({
    title: title.optional(),
    icon: icon.optional(),
    description: description.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const addMemberSchema = z.object({ email: emailSchema }).strict();

export const changeRoleSchema = z
  .object({ role: z.enum(['moderator', 'member']) })
  .strict();
export const transferOwnershipSchema = z.object({ userId: z.uuid() }).strict();
export const setFavoriteSchema = z.object({ isFavorite: z.boolean() }).strict();

export type CreateBoardDto = z.infer<typeof createBoardSchema>;
export type UpdateBoardDto = z.infer<typeof updateBoardSchema>;
export type AddMemberDto = z.infer<typeof addMemberSchema>;
export type ChangeRoleDto = z.infer<typeof changeRoleSchema>;
export type TransferOwnershipDto = z.infer<typeof transferOwnershipSchema>;
export type SetFavoriteDto = z.infer<typeof setFavoriteSchema>;

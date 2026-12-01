import { z } from 'zod';

const content = z.string().trim().min(1).max(10000);

export const createCommentSchema = z.object({ content }).strict();
export const updateCommentSchema = z.object({ content }).strict();

export type CreateCommentDto = z.infer<typeof createCommentSchema>;
export type UpdateCommentDto = z.infer<typeof updateCommentSchema>;

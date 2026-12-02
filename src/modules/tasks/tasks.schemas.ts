import { z } from 'zod';
import { taskPriorityEnum, taskStatusEnum } from '../../db/schema/index.js';

const statusSchema = z.enum(taskStatusEnum.enumValues);
const prioritySchema = z.enum(taskPriorityEnum.enumValues);

const descriptionSchema = z
  .string()
  .trim()
  .max(10000)
  .transform((value) => (value === '' ? null : value));

export const createTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(255).default('New Task'),
    description: descriptionSchema.nullable().optional(),
    status: statusSchema.default('to-do'),
    priority: prioritySchema.default('low'),
    assigneeId: z.uuid().nullable().optional(),
    dueDate: z.iso.date().nullable().optional(),
  })
  .strict();

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    description: descriptionSchema.nullable().optional(),
    priority: prioritySchema.optional(),
    assigneeId: z.uuid().nullable().optional(),
    dueDate: z.iso.date().nullable().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const listTasksQuerySchema = z
  .object({
    status: statusSchema.optional(),
    priority: prioritySchema.optional(),
    assigneeId: z.uuid().optional(),
    hidden: z.enum(['exclude', 'include', 'only']).default('exclude'),
  })
  .strict();

export const moveTaskSchema = z
  .object({
    status: statusSchema,
    afterTaskId: z.uuid().nullable().optional(),
    beforeTaskId: z.uuid().nullable().optional(),
  })
  .strict();

export const moveInListSchema = z
  .object({
    afterTaskId: z.uuid().nullable().optional(),
    beforeTaskId: z.uuid().nullable().optional(),
  })
  .strict();

export const setHiddenSchema = z.object({ hidden: z.boolean() }).strict();

export type CreateTaskDto = z.infer<typeof createTaskSchema>;
export type UpdateTaskDto = z.infer<typeof updateTaskSchema>;
export type ListTasksQueryDto = z.infer<typeof listTasksQuerySchema>;
export type MoveTaskDto = z.infer<typeof moveTaskSchema>;
export type SetHiddenDto = z.infer<typeof setHiddenSchema>;
export type MoveInListDto = z.infer<typeof moveInListSchema>;

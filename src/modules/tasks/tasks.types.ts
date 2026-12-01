import type {
  taskPriorityEnum,
  taskStatusEnum,
} from '../../db/schema/index.js';

export type TaskStatus = (typeof taskStatusEnum.enumValues)[number];
export type TaskPriority = (typeof taskPriorityEnum.enumValues)[number];

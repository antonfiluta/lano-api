import { relations } from 'drizzle-orm';
import { users, boards, boardMembers, tasks, comments } from './tables.js';

export const usersRelations = relations(users, ({ many }) => ({
  boardMemberships: many(boardMembers),
  assignedTasks: many(tasks, {
    relationName: 'task_assignee',
  }),
  createdTasks: many(tasks, {
    relationName: 'task_creator',
  }),
  creditedTasks: many(tasks, {
    relationName: 'task_creditor',
  }),
  authoredComments: many(comments),
}));

export const boardsRelations = relations(boards, ({ many }) => ({
  boardMembers: many(boardMembers),
  tasks: many(tasks),
}));

export const boardMembersRelations = relations(boardMembers, ({ one }) => ({
  user: one(users, {
    fields: [boardMembers.userId],
    references: [users.id],
  }),
  board: one(boards, {
    fields: [boardMembers.boardId],
    references: [boards.id],
  }),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  assignee: one(users, {
    fields: [tasks.assigneeId],
    references: [users.id],
    relationName: 'task_assignee',
  }),
  creator: one(users, {
    fields: [tasks.createdById],
    references: [users.id],
    relationName: 'task_creator',
  }),
  creditor: one(users, {
    fields: [tasks.creditedUserId],
    references: [users.id],
    relationName: 'task_creditor',
  }),
  board: one(boards, {
    fields: [tasks.boardId],
    references: [boards.id],
  }),
  comments: many(comments),
}));

export const commentsRelations = relations(comments, ({ one }) => ({
  task: one(tasks, {
    fields: [comments.taskId],
    references: [tasks.id],
  }),
  author: one(users, {
    fields: [comments.authorId],
    references: [users.id],
  }),
}));

import { type SQL, sql } from 'drizzle-orm';
import { pgEnum, pgTable } from 'drizzle-orm/pg-core';
import * as t from 'drizzle-orm/pg-core';

export const usersRolesEnum = pgEnum('user_role', ['user', 'admin']);
export const boardRolesEnum = pgEnum('board_role', [
  'owner',
  'moderator',
  'member',
]);
export const taskStatusEnum = pgEnum('task_status', [
  'to-do',
  'in-progress',
  'completed',
]);
export const taskPriorityEnum = pgEnum('task_priority', [
  'low',
  'medium',
  'high',
]);

const timestamps = {
  createdAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: t
    .timestamp({ withTimezone: true })
    .notNull()
    .$onUpdate(() => new Date())
    .defaultNow(),
  deletedAt: t.timestamp({ withTimezone: true }),
};

export const users = pgTable(
  'users',
  {
    id: t.uuid().defaultRandom().primaryKey(),
    email: t.varchar({ length: 255 }).notNull(),
    passwordHash: t.varchar({ length: 255 }),
    name: t.varchar({ length: 255 }).notNull(),
    occupation: t.varchar({ length: 255 }),
    role: usersRolesEnum().default('user').notNull(),
    ...timestamps,
  },
  (table) => [
    t.uniqueIndex('users_email_lower_idx').on(sql`lower(${table.email})`),
  ],
);

export const boards = pgTable('boards', {
  id: t.uuid().defaultRandom().primaryKey(),
  title: t.varchar({ length: 255 }).notNull().default('New Board'),
  icon: t.varchar({ length: 255 }).notNull().default('list-check'),
  description: t.text().notNull().default(''),
  archivedAt: t.timestamp({ withTimezone: true }),
  ...timestamps,
});

export const boardMembers = pgTable(
  'board_members',
  {
    userId: t
      .uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    boardId: t
      .uuid()
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    role: boardRolesEnum().default('member').notNull(),
    isFavorite: t.boolean().default(false).notNull(),
    joinedAt: t.timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    t.primaryKey({ columns: [table.userId, table.boardId] }),
    t
      .uniqueIndex('board_single_owner_idx')
      .on(table.boardId)
      .where(sql`${table.role} = 'owner'`),
    t.index('board_members_board_idx').on(table.boardId),
  ],
);

export const tasks = pgTable(
  'tasks',
  {
    id: t.uuid().defaultRandom().primaryKey(),
    title: t.varchar({ length: 255 }).default('New Task').notNull(),
    status: taskStatusEnum().default('to-do').notNull(),
    priority: taskPriorityEnum().default('low').notNull(),
    kanbanPosition: t.doublePrecision().notNull(),
    listPosition: t.doublePrecision().notNull(),
    description: t.text(),

    assigneeId: t.uuid().references(() => users.id, { onDelete: 'set null' }),
    createdById: t
      .uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    creditedUserId: t
      .uuid()
      .notNull()
      .generatedAlwaysAs(
        (): SQL => sql`coalesce(${tasks.assigneeId}, ${tasks.createdById})`,
      ),
    boardId: t
      .uuid()
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),

    dueDate: t.date({ mode: 'string' }),
    completedAt: t.timestamp({ withTimezone: true }),
    hiddenAt: t.timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    t.check(
      'task_completed_consistent',
      sql`(${table.status} = 'completed') = (${table.completedAt} IS NOT NULL)`,
    ),
    t.check(
      'task_hide_only_todo_done',
      sql`${table.hiddenAt} IS NULL OR ${table.status} IN ('to-do', 'completed')`,
    ),
    t.check(
      'task_description_len',
      sql`char_length(${table.description}) BETWEEN 1 AND 10000`,
    ),

    t
      .index('tasks_board_status_pos_idx')
      .on(table.boardId, table.status, table.kanbanPosition)
      .where(sql`${table.deletedAt} IS NULL AND ${table.hiddenAt} IS NULL`),
    t
      .index('tasks_board_list_pos_idx')
      .on(table.boardId, table.listPosition)
      .where(sql`${table.deletedAt} IS NULL AND ${table.hiddenAt} IS NULL`),
    t
      .index('tasks_credited_status_idx')
      .on(table.creditedUserId, table.status)
      .where(sql`${table.deletedAt} IS NULL`),
    t.index('tasks_board_idx').on(table.boardId),
  ],
);

export const comments = pgTable(
  'comments',
  {
    id: t.uuid().defaultRandom().primaryKey(),
    content: t.text().notNull(),

    taskId: t
      .uuid()
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    authorId: t
      .uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    ...timestamps,
  },
  (table) => [
    t.check(
      'comments_content_len',
      sql`char_length(${table.content}) BETWEEN 1 AND 10000`,
    ),
    t
      .index('comments_task_created_idx')
      .on(table.taskId, table.createdAt)
      .where(sql`${table.deletedAt} IS NULL`),
    t.index('comments_author_idx').on(table.authorId),
    t.index('comments_task_idx').on(table.taskId),
  ],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: t.uuid().defaultRandom().primaryKey(),
    userId: t
      .uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    familyId: t.uuid().notNull(),
    tokenHash: t.char({ length: 64 }).notNull(),
    expiresAt: t.timestamp({ withTimezone: true }).notNull(),
    revokedAt: t.timestamp({ withTimezone: true }),
    createdAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    t.uniqueIndex('refresh_tokens_hash_idx').on(table.tokenHash),
    t.index('refresh_tokens_user_idx').on(table.userId),
  ],
);

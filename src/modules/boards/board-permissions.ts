import { boardRolesEnum } from '../../db/schema/index.js';

export type BoardRole = (typeof boardRolesEnum.enumValues)[number];

const RANK: Record<BoardRole, number> = { member: 1, moderator: 2, owner: 3 };

const MIN_ROLE = {
  'board:read': 'member',
  'board:update': 'moderator',
  'board:delete': 'owner',
  'board:transferOwnership': 'owner',

  'member:invite': 'moderator',
  'member:remove': 'moderator',
  'member:changeRole': 'owner',

  'task:read': 'member',
  'task:create': 'member',
  'task:update': 'member',
  'task:delete': 'member',
  'task:move': 'member',
  'task:status': 'member',
  'task:complete': 'member',
  'task:hide': 'member',

  'comment:read': 'member',
  'comment:create': 'member',
  'comment:update': 'member',
  'comment:delete': 'member',
  'comment:deleteAny': 'moderator',
} as const satisfies Record<string, BoardRole>;

export type BoardAction = keyof typeof MIN_ROLE;

export function meetsMinRole(role: BoardRole, action: BoardAction): boolean {
  return RANK[role] >= RANK[MIN_ROLE[action]];
}

export function can(
  role: BoardRole,
  action: BoardAction,
  ctx: { targetRole?: BoardRole } = {},
): boolean {
  if (!meetsMinRole(role, action)) return false;
  if (action === 'member:remove') {
    return role === 'owner' || ctx.targetRole === 'member';
  }
  return true;
}

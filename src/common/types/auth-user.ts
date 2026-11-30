import type { Request } from 'express';
import type { usersRolesEnum } from '../../db/schema/index.js';

export type UserRole = (typeof usersRolesEnum.enumValues)[number];

export interface AuthUser {
  id: string;
  role: UserRole;
}

export type AuthedRequest = Request & { user?: AuthUser };

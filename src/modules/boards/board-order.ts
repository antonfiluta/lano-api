import { asc, desc } from 'drizzle-orm';
import { boardMembers, boards } from '../../db/schema/index.js';

export const boardListOrder = [
  desc(boardMembers.isFavorite),
  asc(boards.createdAt),
  asc(boards.id),
];

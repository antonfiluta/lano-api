import { sql } from 'drizzle-orm';
import type { DbTx } from '../../db/db.types.js';
import type { MoveError } from './tasks.types.js';

export interface PositionedItem {
  id: string;
  pos: number;
}

// A closed union: only these two names can ever reach sql.raw below
export type PositionColumn = 'kanban_position' | 'list_position';

// If two positions are closer than this, we renumber the whole column/list.
const MIN_GAP = 1e-6;

// One SQL statement for many rows (no N+1 loop)
async function writePositions(
  tx: DbTx,
  column: PositionColumn,
  rows: PositionedItem[],
): Promise<void> {
  if (rows.length === 0) return;
  const values = sql.join(
    rows.map((row) => sql`(${row.id}::uuid, ${row.pos}::double precision)`),
    sql`, `,
  );
  await tx.execute(
    sql`UPDATE tasks SET ${sql.raw(column)} = v.pos FROM (VALUES ${values}) AS v(id, pos) WHERE tasks.id = v.id`,
  );
}

function positionBetween(prev: number | null, next: number | null): number {
  if (prev !== null && next !== null) return (prev + next) / 2;
  if (prev !== null) return prev + 1; // last
  if (next !== null) return next - 1; // first (also correct for negative numbers)
  return 1; // empty
}

// `column` = the ordered items WITHOUT the moved task.
// Returns the new position, or an error code. Used by the kanban move AND the list move.
export async function resolvePosition(
  tx: DbTx,
  column: PositionedItem[],
  neighbors: { afterTaskId?: string | null; beforeTaskId?: string | null },
  positionColumn: PositionColumn,
): Promise<number | MoveError> {
  const afterIdx = neighbors.afterTaskId
    ? column.findIndex((item) => item.id === neighbors.afterTaskId)
    : -1;
  const beforeIdx = neighbors.beforeTaskId
    ? column.findIndex((item) => item.id === neighbors.beforeTaskId)
    : -1;

  if (
    (neighbors.afterTaskId && afterIdx < 0) ||
    (neighbors.beforeTaskId && beforeIdx < 0)
  ) {
    return 'neighbor_invalid';
  }
  if (
    neighbors.afterTaskId &&
    neighbors.beforeTaskId &&
    afterIdx >= beforeIdx
  ) {
    return 'invalid_order';
  }

  // Where the task goes (0 = first)
  const index = neighbors.afterTaskId
    ? afterIdx + 1
    : neighbors.beforeTaskId
      ? beforeIdx
      : column.length;

  // The REAL neighbors from the database, never numbers from the client
  const prev: PositionedItem | undefined = column[index - 1];
  const next: PositionedItem | undefined = column[index];

  if (prev && next && next.pos - prev.pos < MIN_GAP) {
    // No space left: renumber everything and keep a free slot for our task
    await writePositions(
      tx,
      positionColumn,
      column.map((item, i) => ({
        id: item.id,
        pos: i < index ? i + 1 : i + 2,
      })),
    );
    return index + 1;
  }

  return positionBetween(prev?.pos ?? null, next?.pos ?? null);
}

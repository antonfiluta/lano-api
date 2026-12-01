import type { TaskStatus } from './tasks.types.js';

export function statusFields(
  newStatus: TaskStatus,
  previous?: { status: TaskStatus; completedAt: Date | null },
) {
  const completedAt =
    previous && previous.status === newStatus
      ? previous.completedAt
      : newStatus === 'completed'
        ? new Date()
        : null;

  return { status: newStatus, completedAt, hiddenAt: null };
}

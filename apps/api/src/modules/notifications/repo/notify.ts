import type { JobPayload } from '@app/shared';
import type { Emit } from '../../../infra/jobs';

/** People are never told about what they did themselves. */
export const notify = async (
  emit: Emit,
  event: Omit<JobPayload<'notify'>, 'at'>,
): Promise<void> => {
  if (event.recipientId === event.actorId) return;
  await emit('notify', { ...event, at: new Date().toISOString() });
};

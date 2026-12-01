import { createStore } from '@/shared/store';

/** `live`: hints arrive. Otherwise the screens poll more. */
export const realtimeStatus = createStore<'connecting' | 'live' | 'degraded'>('connecting');

/** Posts currently rendered, rechecked on a timer so no card stays stale. */
export const onScreen = createStore<readonly string[]>([]);

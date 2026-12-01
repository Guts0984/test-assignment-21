let running: Promise<boolean> | undefined;

const send = async (): Promise<boolean> => {
  const response = await fetch('/api/auth/refresh', { method: 'POST' });
  return response.ok;
};

const inTurn = async (): Promise<boolean> => {
  if (!('locks' in navigator)) return send();
  return await navigator.locks.request('session-refresh', send);
};

/**
 * A refresh token works once. Requests of this tab share one call, and tabs take turns
 * through a browser lock, so the next one presents the cookie the previous one received.
 */
export const refreshSession = (): Promise<boolean> => {
  running ??= inTurn()
    .catch(() => false)
    .finally(() => {
      running = undefined;
    });
  return running;
};

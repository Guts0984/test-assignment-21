import type { Position } from '../repo/notifications.repo';

const SHAPE =
  /^n1\|(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?[+-]\d{2}(?::\d{2})?)\|([1-9]\d{0,17})$/;

export const encodePosition = ({ at, id }: Position): string =>
  Buffer.from(`n1|${at}|${id}`).toString('base64url');

export const decodePosition = (cursor: string): Position | undefined => {
  const match = SHAPE.exec(Buffer.from(cursor, 'base64url').toString('utf8'));
  const [, at, id] = match ?? [];
  return at !== undefined && id !== undefined ? { at, id } : undefined;
};

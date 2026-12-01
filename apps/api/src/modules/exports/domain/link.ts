import { createHmac, timingSafeEqual } from 'node:crypto';

const sign = (secret: string, exportId: string, owner: number, expires: number): Buffer =>
  createHmac('sha256', secret).update(`${exportId}.${owner}.${expires}`).digest();

/** A link that names its export, its owner and its end of life. */
export const downloadUrl = (
  secret: string,
  exportId: string,
  owner: number,
  expiresAtSec: number,
): string =>
  `/api/exports/${exportId}/download?expires=${expiresAtSec}&signature=${sign(
    secret,
    exportId,
    owner,
    expiresAtSec,
  ).toString('base64url')}`;

export const linkValid = (
  secret: string,
  link: { exportId: string; owner: number; expires: number; signature: string },
  nowSec: number,
): boolean => {
  const given = Buffer.from(link.signature, 'base64url');
  const expected = sign(secret, link.exportId, link.owner, link.expires);
  return (
    given.length === expected.length && timingSafeEqual(given, expected) && link.expires > nowSec
  );
};

/** Constants shared with the web app. No imports: the feed page must not pull in zod. */
export const PAGE_SIZE_DEFAULT = 20;
export const PAGE_SIZE_MAX = 50;
export const POST_TEXT_MAX = 2200;
export const POST_PHOTOS_MAX = 4;
export const COMMENT_TEXT_MAX = 1000;
export const BIO_MAX = 300;
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
/** Widths of the three WebP sizes the worker makes. */
export const PHOTO_WIDTHS = [360, 720, 1280] as const;
export const SOCKET_PATH = '/socket.io';
/** How often an open screen rechecks what it shows: cards lag by at most 2 seconds. */
export const STATE_POLL_MS = 1500;
/** Posts per state check. */
export const STATE_BATCH_MAX = 100;

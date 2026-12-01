/** Must match next_post_id() in the database. */
export const POST_ID_EPOCH_MS = Date.UTC(2020, 0, 1);
const SEQUENCE_BITS = 22n;
const SEQUENCE_MASK = (1n << SEQUENCE_BITS) - 1n;

/** For data with a chosen publication time (seed, bench). Live posts get ids from the database. */
export const postIdAt = (timeMs: number, sequence: number): bigint =>
  (BigInt(timeMs - POST_ID_EPOCH_MS) << SEQUENCE_BITS) | (BigInt(sequence) & SEQUENCE_MASK);

export const postIdTimeMs = (id: bigint): number => Number(id >> SEQUENCE_BITS) + POST_ID_EPOCH_MS;

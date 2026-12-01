/**
 * A post gets its id when its transaction starts, so one committing a moment late can carry an
 * id below the newest post already shown. The new-post check therefore looks this far back;
 * clients drop the ids they already have.
 */
export const NEW_POST_OVERLAP_MS = 5_000;

export const newerThan = (since: string): string => {
  const floor = BigInt(since) - (BigInt(NEW_POST_OVERLAP_MS) << 22n);
  return (floor > 0n ? floor : 0n).toString();
};

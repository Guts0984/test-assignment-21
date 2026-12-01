# Bugs found by tests

| # | Bug | Found by | Fix |
| --- | --- | --- | --- |
| 1 | The notification sweeper claimed rows with `SKIP LOCKED`. A recipient receiving a steady stream of events had its row locked by writers almost all the time, so it was skipped and socket messages were delayed without bound | `apps/api/test/int/realtime.int.spec.ts` "at most one message per second …" | The sweeper waits for the lock and re-checks; writers update the row only when it is not already marked |
| 2 | The worker test harness started `node` with an environment without `PATH`; it passed locally and failed on a clean CI runner | CI, B5 | Spawn `process.execPath` |
| 3 | Export of 20,000 posts peaked at 219 MB, over the 200 MB budget: the worker loaded the Prisma client and the HEIC decoder at start and the V8 heap was unbounded | `apps/api/test/int/exports.int.spec.ts` "RSS bounded on 20k posts" | Both are loaded on first use; the worker starts with a bounded heap |
| 4 | Loading the HEIC decoder lazily used a path only `require` resolves, so every HEIC upload ended as "unreadable" | `apps/api/test/int/media.int.spec.ts` "a real HEIC becomes three WebP sizes" | Import the file with its extension |

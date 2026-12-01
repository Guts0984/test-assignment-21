# Bugs found by tests

| # | Bug | Found by | Fix |
| --- | --- | --- | --- |
| 1 | The notification sweeper claimed rows with `SKIP LOCKED`. A recipient receiving a steady stream of events had its row locked by writers almost all the time, so it was skipped and socket messages were delayed without bound | `apps/api/test/int/realtime.int.spec.ts` "at most one message per second …" | The sweeper waits for the lock and re-checks; writers update the row only when it is not already marked |
| 2 | The worker test harness started `node` with an environment without `PATH`; it passed locally and failed on a clean CI runner | CI, B5 | Spawn `process.execPath` |
| 3 | Export of 20,000 posts peaked at 219 MB, over the 200 MB budget: the worker loaded the Prisma client and the HEIC decoder at start and the V8 heap was unbounded | `apps/api/test/int/exports.int.spec.ts` "RSS bounded on 20k posts" | Both are loaded on first use; the worker starts with a bounded heap |
| 4 | Loading the HEIC decoder lazily used a path only `require` resolves, so every HEIC upload ended as "unreadable" | `apps/api/test/int/media.int.spec.ts` "a real HEIC becomes three WebP sizes" | Import the file with its extension |
| 5 | Compose did not hand `PUBLIC_ORIGIN` and `EDGE_SUBNET` to the containers: on any non-default setup the API refused the app's own writes and sockets, and would not trust nginx, so every client shared one rate-limit address | `apps/web/e2e/*` on the test stack | Both are interpolated into the containers; the origin check also accepts the host the request was sent to |
| 6 | A socket hint or state check answering about an earlier tap overwrote the heart while a later tap was in flight, so quick taps could end in the wrong state | `apps/web/e2e/like-two-tabs.spec.ts` under `--repeat-each=3` | Hints are ignored while a like is in flight, and answers asked for before the latest tap are dropped |

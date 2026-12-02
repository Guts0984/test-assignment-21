# Social feed

> Built and tested on Linux, with Docker Engine and with Docker Desktop. It has not been run on macOS by the author: see [Platforms](#platforms).

Results against the budgets, with those that are missed, are under [Budgets](#budgets). The plan, assumptions and deviations are in [plan.md](plan.md).

## Run

Requirements: Docker with Compose v2 (Docker Engine 25 or newer, or Docker Desktop).

```bash
cp .env.example .env
docker compose up --build
```

Then open <http://localhost:8080> (Swagger: <http://localhost:8080/docs>). Migrations, the storage
bucket and the demo data are created by the one-shot `migrate` service; there are no other steps.
The services are `postgres`, `redis`, `minio`, `migrate`, `api` ×3, `worker`, `web` and `nginx`.

## Tests

Requirements: Node.js 24 and pnpm 12, besides Docker.

```bash
cp .env.example .env
pnpm install
pnpm infra:up       # postgres, redis, minio for the local suites
pnpm check:client   # regenerates the web API client and fails on any difference
pnpm typecheck
pnpm lint
pnpm test           # unit, integration, query-count and adversarial suites
pnpm build

pnpm stack:up       # a second, throwaway stack on port 8180
pnpm test:stack     # nginx + api ×3 + worker ×2: kill -9, Redis outage, limits
pnpm --filter @app/web exec playwright install chromium
pnpm e2e            # the five journeys, 375 px screen, no retries
pnpm stack:down
```

Running the apps without containers: `pnpm infra:up && pnpm db:migrate && pnpm db:seed`.

## Benchmarks

```bash
cp .env.example .env
pnpm install
pnpm --filter @app/bench exec playwright install chromium   # for process 10
pnpm bench                      # all 10 processes; exit code 1 if any budget is missed
pnpm bench --only 1,2 --keep    # some processes, leaving the stack running
pnpm bench --only 1,2 --reuse   # again on the same stack and data
```

`pnpm bench` builds its own compose project (`feed-bench`, port 8090) with empty volumes, so the
demo database is never touched. The stack is pinned to 4 logical CPUs (`BENCH_CPUS`) with memory
limits under 8 GB, rate limits are raised out of the way, and the load generator runs on the
remaining CPUs. Results are printed and saved to `bench/results/<label>.json` (`--label`).

Data, generated in SQL in about 30 s and 767 MB on disk (Postgres including its log, plus MinIO):
50,001 users; one author followed by all other 50,000; 200 readers following exactly 2,000
accounts; 1,000 users following 200 to 2,000; everybody else following 3; 100,020 posts, 20,000
of them (and 50,000 likes) belonging to the export subject. Feed entries are materialized in
full for the readers and partly for the 1,000, which is what keeps the set under 1 GB.

How the load is read: "200 readers at once" is 200 clients, each asking for a page about once a
second; the same readers with no pause are measured too and shown as information only. Likes and
searches arrive at a fixed rate whether or not earlier ones were answered, and latency counts
from the moment a request was due. Between processes the API is restarted and left-over jobs are
drained, so that one overloaded process cannot slow the next.

## Optimization journal

The straightforward version first, then one commit per optimization. Tables are generated from
`bench/results/` (`node scripts/journal-table.mjs`) and checked against them in CI.
Latencies are milliseconds.

Measured on an i5-1155G7 laptop (4 cores, 8 threads) running Linux. The load generator's threads
share physical cores with the stack, and unrelated containers were running on the machine, so the
figures are somewhat pessimistic.

### Baseline: the straightforward version

<!-- journal: before=- after=baseline processes=1,2,3,4,5,6,7,8,9,10 -->

| # | Figure | Before | After |
| --- | --- | --- | --- |
| 1 | p50 / p95 ms, result | — / — / — | 2076.2 / 2511.4 / FAIL |
| 1 | paced requests | — | 2106 |
| 1 | no think time pages per second | — | 109 |
| 2 | p50 / p95 ms, result | — / — / — | 1405.5 / 3104.1 / FAIL |
| 2 | posts repeated across pages | — | 0 |
| 2 | pages 46-50 p95 ms | — | 2241.5 |
| 3 | p50 / p95 ms, result | — / — / — | 165.0 / 276.7 / PASS |
| 3 | ordinary max ms | — | 332.2 |
| 3 | 50k author slowest ms | — | 794.8 |
| 3 | followers lacking a post | — | 0 |
| 4 | p50 / p95 ms, result | — / — / — | 5693.7 / 6148.8 / FAIL |
| 4 | kill -9 of an api copy p95 ms | — | 7286 |
| 4 | steady failed | — | 87659 |
| 4 | counter exact after ms | — | -1 |
| 5 | p50 / p95 ms, result | — / — / — | 5000.5 / 5002.0 / FAIL |
| 5 | people in the group | — | 10000 |
| 5 | smallest gap between messages ms | — | 997.5 |
| 5 | jobs finished after last like ms | — | 30602.8 |
| 6 | p50 / p95 ms, result | — / — / — | 5001.4 / 5002.5 / FAIL |
| 6 | expected person missing | — | 0 |
| 6 | search failed | — | 1500 |
| 7 | p50 / p95 ms, result | — / — / — | 5210.6 / 6581.6 / FAIL |
| 7 | slowest ready ms | — | 6651.4 |
| 7 | worker peak MB | — | 284.9 |
| 7 | failed | — | 0 |
| 8 | p50 / p95 ms, result | — / — / — | 1952.2 / 2732.3 / PASS |
| 8 | feed p95 growth % | — | 4 |
| 8 | worker peak MB | — | 123.5 |
| 8 | export p50 ms | — | 4015.5 |
| 9 | p50 / p95 ms, result | — / — / — | 6168.2 / 8688.1 / FAIL |
| 9 | failed or wrong answers in the whole run | — | 377606 |
| 9 | feed recovered p95 ms | — | 5916.1 |
| 9 | likes recovered p95 ms | — | 6318 |
| 10 | p50 / p95 ms, result | — / — / — | — / — / PASS |
| 10 | Lighthouse performance (median of 3) | — | 99 |
| 10 | feed JS gzip KB | — | 164.5 |
| 10 | most DOM nodes | — | 258 |
| 10 | requests caused by Back | — | 0 |

### O1 — Feed pages (processes 1 and 2)

- **Bottleneck:** every page, first or deep, read the reader's whole history and sorted it to
  return 20 posts.
- **How it was found:** `EXPLAIN (ANALYZE, BUFFERS)` on the bench data, a reader with 10,015 feed
  entries: `Index Scan ... rows=10015`, `HashAggregate rows=10015`, `Buffers: shared hit=30098`,
  34 ms of database time per page. At 200 pages per second that is more than the stack's 4 CPUs.
- **Change:** each of the two sources (distributed entries, pending posts) now walks an index
  newest first and stops after one page (`ORDER BY ... DESC LIMIT` inside each branch). The cursor
  became a plain range (`post_id < $2`) that the primary key can seek to. Pending posts got a
  partial index on `(id DESC)` (migration `0003`), replacing the per-author one, which was probed
  once per followed account. After: 0.76 ms, 82 buffers.
- **Cost:** one index replaced another, so writes cost the same. Memory and freshness are
  unchanged. The query repeats the order and limit in each branch, which is slightly longer.

<!-- journal: before=baseline after=o1-feed processes=1,2 -->

| # | Figure | Before | After |
| --- | --- | --- | --- |
| 1 | p50 / p95 ms, result | 2076.2 / 2511.4 / FAIL | 5.5 / 9.2 / PASS |
| 1 | paced requests | 2106 | 5994 |
| 1 | no think time pages per second | 109 | 461 |
| 2 | p50 / p95 ms, result | 1405.5 / 3104.1 / FAIL | 5.3 / 21.1 / PASS |
| 2 | posts repeated across pages | 0 | 0 |
| 2 | pages 46-50 p95 ms | 2241.5 | 7 |

### O2 — Batched like writes and one notification job per second (processes 4 and 5)

- **Bottleneck:** every like was its own transaction of seven round trips, all of them queued on
  the one counter row of a popular post, and every like also created a notification job.
- **How it was found:** reading the statements of one like against the baseline: counter row lock
  held until commit, so one hot post allows about one like per commit time. In process 5 the
  10,000 jobs finished 30 s after the last like.
- **Change:** each API copy collects likes for `LIKE_BATCH_MS` (8 ms) and writes a whole batch in
  one statement: insert or delete the like rows, add one row per post to `counter_deltas`, and at
  most one notification job per post and second. Counts are read as total plus pending deltas;
  the worker folds the deltas every 500 ms and recounts everything as a safety net every 10 min.
  The reply is sent only after the batch has committed.
- **Result:** process 5 passes. Process 4 **did not improve** with this change alone: the API
  processes were still out of CPU (see O3).
- **Cost:** up to 8 ms added to a like. A new table and a folding job. Reading a count sums the
  pending deltas (a few hundred rows for the hottest post). A like of one batch fails together
  with its batch. A notification can arrive about a second later.
- The load generator now raises process 4 and 9 to full rate in steps before measuring; the
  baseline figures were taken without the steps.

<!-- journal: before=baseline after=o2-likes processes=4,5 -->

| # | Figure | Before | After |
| --- | --- | --- | --- |
| 4 | p50 / p95 ms, result | 5693.7 / 6148.8 / FAIL | 5395.8 / 6154.6 / FAIL |
| 4 | kill -9 of an api copy p95 ms | 7286 | 6821.6 |
| 4 | steady failed | 87659 | 62375 |
| 4 | counter exact after ms | -1 | 23985.4 |
| 5 | p50 / p95 ms, result | 5000.5 / 5002.0 / FAIL | 13.9 / 16.7 / PASS |
| 5 | people in the group | 10000 | 10000 |
| 5 | smallest gap between messages ms | 997.5 | 1002.7 |
| 5 | jobs finished after last like ms | 30602.8 | 1511.7 |

### O3 — Work done for every request (process 4)

- **Bottleneck:** CPU of the three API processes.
- **How it was found:** `docker stats` during 3,000 likes per second showed the API processes
  using the stack's 4 CPUs; a CPU profile of one copy showed about a quarter of its time in token
  verification through the asynchronous Web Crypto API, then response header writing, socket
  publishing and Redis commands.
- **Change:** the access token is verified with the synchronous HMAC of `node:crypto` (same checks:
  one algorithm, no other header fields) and the result remembered until it expires; Redis
  commands of one event-loop turn share a round trip; API answers carry only the security headers
  that matter for data, and no ETag; a like no longer sends a socket message to the person's other
  tabs.
- **Cost:** our own 30 lines of token verification instead of a library call. Up to 20,000
  verified tokens held in memory per process. Another open tab shows a like with its next state
  check, up to 1.5 s later, instead of at once.
- **Still over budget** if the table says FAIL for process 4: see the closing note of the journal.

<!-- journal: before=o2-likes after=o3-requests processes=4,5 -->

| # | Figure | Before | After |
| --- | --- | --- | --- |
| 4 | p50 / p95 ms, result | 5395.8 / 6154.6 / FAIL | 18.6 / 110.3 / FAIL |
| 4 | kill -9 of an api copy p95 ms | 6821.6 | 530.1 |
| 4 | steady failed | 62375 | 0 |
| 4 | counter exact after ms | 23985.4 | 40.1 |
| 5 | p50 / p95 ms, result | 13.9 / 16.7 / PASS | 13.5 / 21.2 / PASS |
| 5 | people in the group | 10000 | 10000 |
| 5 | smallest gap between messages ms | 1002.7 | 1003.3 |
| 5 | jobs finished after last like ms | 1511.7 | 1507.4 |

### O4 — People search (process 6)

- **Bottleneck:** every search compared the query with every word of every user (50,000 users,
  200,000 words) using an edit-distance function; under 50 requests per second all of them timed
  out at 5 s.
- **How it was found:** `EXPLAIN (ANALYZE, BUFFERS)` showed a sequential scan of `users` with
  50,000 loops. After the first fix the same tool showed `Execution Time: 50 ms` for plan nodes
  that took 0.5 ms in total: Postgres compiled code (JIT) for a query its cost estimate wrongly
  called expensive.
- **Change:** two derived tables kept current by a trigger on `users`: `search_words` (nick, full
  name, each word of the name) for prefix lookups on a byte-ordered index, and `search_keys` (the
  first six letters of each word, whole and with one letter deleted, once per distinct word) to
  find words one slip away. Exact beginnings are looked up first; the typo path runs only if they
  do not fill the answer, in two steps so that the second is planned for the few words found.
  Words that are the query with one slip come before words that only begin like it. Candidates
  are ranked by followers first and checked for visibility one by one until ten pass. JIT is off.
- **Cost:** about 850,000 extra rows (60 MB), written when a nick or name changes (a few rows
  per user). A typo is found only inside one word and within its first letters; a typo in the
  second word of a multi-word query is not corrected.

<!-- journal: before=baseline after=o4-search processes=6 -->

| # | Figure | Before | After |
| --- | --- | --- | --- |
| 6 | p50 / p95 ms, result | 5001.4 / 5002.5 / FAIL | 7.6 / 19.9 / PASS |
| 6 | expected person missing | 0 | 0 |
| 6 | search failed | 1500 | 0 |

### O5 — Photo processing (process 7)

- **Bottleneck:** 20 photos of 10 MB queue behind three processed at a time, and each was decoded
  from the full-size original once per output size.
- **How it was found:** timing one 12-megapixel JPEG through the worker's own code outside the
  stack: 0.8–1.1 s each, decoding and the 1280-pixel WebP encode being the largest parts.
- **Change:** the original is decoded once, shrunk to 1280 pixels on load, and all three sizes are
  encoded from that buffer; WebP encoding effort lowered to 2. One photo takes 0.4–0.5 s.
- **Cost:** on a smooth test image, files about 6.5 % larger and 0.4 dB lower PSNR than at the
  default effort.
- **Result:** cut from 6.6 s to 4.6 s, continued in O7. The figure is for a 12-megapixel JPEG.

<!-- journal: before=baseline after=o5-photos processes=7 -->

| # | Figure | Before | After |
| --- | --- | --- | --- |
| 7 | p50 / p95 ms, result | 5210.6 / 6581.6 / FAIL | 3475.7 / 4588.3 / FAIL |
| 7 | slowest ready ms | 6651.4 | 4643.3 |
| 7 | worker peak MB | 284.9 | 280.2 |
| 7 | failed | 0 | 0 |

### O6 — Statement and log cost of a like (process 4)

- **Bottleneck:** half of the like statement's time was parsing and planning, and the post's count was summed again for every like of a batch.
- **How it was found:** `log_min_duration_statement = 0` during the load: parse and bind took about 2 ms of a 4 ms statement.
- **Change:** the statement is prepared once per connection; the count is computed once per post; the write-ahead log is compressed (`wal_compression=lz4`); nginx gives up on a dead copy after 150 ms.
- **Cost:** one prepared statement per connection; a little CPU for compression.
- **Result:** p95 110 to 33 ms, still over 30 ms. These changes were measured together, with the CPU turbo off (before: on). Other runs on the same 8 ms setting ranged from 20 to 46 ms, and two runs right after a start collapsed to about 3 s; heat throttling of the laptop is the likely reason but was not proven for those runs.

<!-- journal: before=o3-requests after=o6-likes processes=4 -->

| # | Figure | Before | After |
| --- | --- | --- | --- |
| 4 | p50 / p95 ms, result | 18.6 / 110.3 / FAIL | 15.3 / 32.9 / FAIL |
| 4 | kill -9 of an api copy p95 ms | 530.1 | 488.4 |
| 4 | steady failed | 0 | 0 |
| 4 | counter exact after ms | 40.1 | 25.9 |

### O7 — Moving photo bytes (process 7)

- **Bottleneck:** not the rendering (about 125 ms of CPU per photo) but the uploads: the three API copies spent about 4 CPU seconds on 20 files.
- **How it was found:** CPU counters of the containers during the run, and the queued and finished times of each job.
- **Change:** the API streams an upload to storage with one presigned PUT instead of buffering and hashing 5 MB parts; WebP effort 0; the allocator returns large buffers at once; ordinary JPEGs need no thread.
- **Cost:** about 7 % larger files than with effort 2. The parts were measured together. The after figures are from the run of O9.
- **HEIC:** decoded natively since then. Outside the benchmark, on the demo stack with the CPU turbo off, 20 pictures of 12 megapixels were ready in 12.7 s with a sampled worker peak of 281 MB (33 to 49 s and up to 380 MB with the wasm decoder). That is still over the 3 s the process asks for; the benchmark measures JPEG.

<!-- journal: before=o5-photos after=o9-like-window processes=7 -->

| # | Figure | Before | After |
| --- | --- | --- | --- |
| 7 | p50 / p95 ms, result | 3475.7 / 4588.3 / FAIL | 1800.7 / 2545.5 / PASS |
| 7 | slowest ready ms | 4643.3 | 2650.4 |
| 7 | worker peak MB | 280.2 | 282.3 |
| 7 | failed | 0 | 0 |

### O8 — Exports rest between batches (process 8)

- **Bottleneck:** an export read and compressed as fast as it could and took CPU from feed readers.
- **How it was found:** the full run after the review fixes: feed p95 grew 59 % during exports.
- **Change:** smaller batches (500 rows), and after each a rest of four times its duration.
- **Cost:** an export of 20,000 posts takes 4.7 s instead of 0.8 s.

<!-- journal: before=o6-likes after=o9-like-window processes=8 -->

| # | Figure | Before | After |
| --- | --- | --- | --- |
| 8 | p50 / p95 ms, result | 6.8 / 14.8 / FAIL | 6.0 / 9.4 / PASS |
| 8 | feed p95 growth % | 58.6 | 10.8 |
| 8 | worker peak MB | 127.1 | 128.8 |
| 8 | export p50 ms | 817.2 | 4663 |

### O9 — Shorter like window (process 4): no gain, reverted

- **Idea:** collect likes for 3 ms instead of 8 (`LIKE_BATCH_MS`); alone it lowered the median from 14 to 11 ms.
- **Result:** in a full run process 4 got no better at p95, so the setting is back at 8 ms. This run also contains O7 and O8, which is where their figures come from.

<!-- journal: before=o6-likes after=o9-like-window processes=4,9 -->

| # | Figure | Before | After |
| --- | --- | --- | --- |
| 4 | p50 / p95 ms, result | 15.3 / 32.9 / FAIL | 16.7 / 43.6 / FAIL |
| 4 | kill -9 of an api copy p95 ms | 488.4 | 871.1 |
| 4 | steady failed | 0 | 0 |
| 4 | counter exact after ms | 25.9 | 26 |
| 9 | p50 / p95 ms, result | 13.2 / 40.9 / FAIL | 12.5 / 48.2 / FAIL |
| 9 | failed or wrong answers in the whole run | 0 | 0 |
| 9 | feed recovered p95 ms | 57.7 | 67.4 |
| 9 | likes recovered p95 ms | 108.5 | 116.9 |

### O10 — Docker Desktop (processes 1–5, 7 and 9)

Everything before this was measured on Docker Engine. On Docker Desktop for Linux (a virtual machine with 4 CPUs and 8 GB) the same code missed the data limit (117 s) and processes 3 (p95 1,511 ms), 4 (88.9 ms, 531 ms during the kill), 7 (13.4 s) and 9 (feed 783 ms without Redis). These first readings come from single partial runs and are not in a results file.

| Bottleneck | How it was found | Change | Cost |
| --- | --- | --- | --- |
| Every publish waited for the disk while holding the publish lock | Half the posts took half the total time | The commit does not wait; one shared flush after the lock does, before the answer | One more statement per post |
| Like batches and jobs waited for the disk | Reasoned from the one above, then measured | Likes and worker jobs commit without waiting | If the Postgres server itself dies, the likes of the last moments can be lost, with their counter deltas, so counters stay right. Jobs run again |
| Health checks started four Node processes every 3 s | `top` in the virtual machine | Every second while starting, then every 30 s | A hung container is noticed later |
| Two feed statements were planned for every page | Postgres at 1.7 of 4 CPUs in process 9 | Prepared once per connection | One plan per connection |
| Pending like deltas were read once per post of a page | Query plan | Read once per page | None |
| Failing lookups of `redis` held up lookups of `postgres` | A lookup timed inside a container with Redis stopped: 2.8–6 s, then 1 ms | `UV_THREADPOOL_SIZE=16` | Up to 12 more threads |
| Each new like locked the post's row and the person's row for two foreign keys; all likes of a hot post lock the same row | Reading the schema; four runs of process 4 on one stack | The keys on `likes` are gone: p95 48.2 and 37.4 ms with them, 30.6 and 30.3 without | The database no longer refuses a like of a post or person that does not exist; the statement joins the post, and neither kind of row is ever deleted |
| The bench loader rewrote the same pages through the log | Times of its steps, checkpoints every 2 s in the Postgres log | Indexes after the rows; the load runs at the minimal log level without flushes, then the database restarts with its normal settings and everything is flushed, all inside the timed part | Two restarts of the throwaway database |

The changes were measured together except for the feed plans (first page 23.2 to 6.4 ms, after the earlier changes) and the name lookups. Tried and not kept: a 4 ms like window (36.8 to 35.7 ms, worse during the kill), a larger young heap (`--max-semi-space-size=64`: 922 ms and timeouts in one run), rate-limit calls grouped for 2 ms (process 4: 35.5 to 35.0 ms; process 9 had one better run, feed 78 and likes 232 ms afterwards, which was not repeated), smaller socket buffers (process 7: 10.5 s); flushing while the test data loads (62 and 114 s); a batch window counted from the arrival of a like, with two batches at once (process 4: 45.7 and 42.2 ms, no better than the 35 to 59 ms before); and letting each API copy receive one or two photos at a time (process 7: 4.2 to 4.6 s, as before).

## Fan-out

| Topic | Design |
| --- | --- |
| Read | The feed is `feed_entries` of the viewer plus posts that are still `pending` fan-out from followed authors, deduplicated by id and paged by `id < cursor`. Follows, blocks and deletion are re-checked in the same statement |
| Why a post is never missing | A committed post is in the `pending` branch immediately, so the feed does not depend on the worker or Redis; they only make reads cheaper |
| Write | The worker copies the post into follower feeds in chunks of `FANOUT_CHUNK` (`INSERT … SELECT … ON CONFLICT DO NOTHING`); the last chunk marks the post distributed in the same transaction |
| Why a 50 000-follower author delays nobody | Publishing writes one row plus one outbox job; the follower copies are made later in short chunked transactions, and `FANOUT_CONCURRENCY` jobs run side by side, so a normal author's job is not queued behind 50 000 rows of work |
| Repeats and crashes | The primary key `(user_id, post_id)` makes a repeated or resumed chunk a no-op; after `kill -9` the lease expires and the job resumes |
| Unfollow mid-fan-out | Rows may be written, but every read re-checks the follow, so nothing leaks |

## Caches

| What | Where | Why it cannot show too much |
| --- | --- | --- |
| Rate-limit counters | Redis, expire with the window | Contain no content |
| Photos in the browser | `private, max-age=1, must-revalidate` + ETag | Revalidation runs the visibility check, so revocation holds within 2 s |
| Pages of the feed in the web app | TanStack Query | Socket hints remove a post or author at once; while sockets are degraded the page polls the list of visible ids |
| Post cards, counters, search | Not cached in Redis | Read from Postgres on every request; the speed comes from indexes and query shape, see the journal |

Redis holds only limiter counters, the Socket.IO adapter and queues. With Redis empty or stopped every read still works from Postgres.

## Counters

Likes are written by a short group commit: the `likes` row (`ON CONFLICT DO NOTHING` / `DELETE … RETURNING`) and one `counter_deltas` row per post in one transaction, and only a row that really changed produces a delta. A read returns the stored count plus the pending deltas in one snapshot, so it is exact whether or not the worker has folded them yet. The worker folds deltas every `COUNTER_ROLLUP_MS`; a reconciler recounts everything from the tables every `COUNTER_RECONCILE_SEC` and corrects drift. `CHECK (count >= 0)` guards every counter.

## Background jobs

| Job | Queued when | Retries and dedupe | After Redis loss |
| --- | --- | --- | --- |
| Fan-out | A post is published | Outbox row with a unique key; chunks are idempotent | The reconciler finds the open row and runs or re-enqueues it |
| Photo processing | A photo is uploaded | Key per photo; output overwrites the same objects | Same |
| Notification touch and emit | A like, comment or follow | One key per target and second | Same; emits are throttled in Postgres |
| Counter roll-up and reconcile | Timers in the worker | Advisory lock, safe to repeat | Timers do not need Redis |
| Data export | The owner asks | One active export per user | Same |
| Cleanup and sweepers | Timers | Idempotent deletes | Same |

Every job starts as a row in the outbox table, written in the transaction of the change. The api announces it to BullMQ after commit as a fast path; the worker's reconciler announces anything unfinished or unclaimed; while Redis is unreachable it runs jobs directly from Postgres. A running job holds a lease (`OUTBOX_LEASE_SEC`), a silent one is taken over, failures back off, and after `OUTBOX_MAX_ATTEMPTS` the job is marked failed (its row stays in the outbox table with `failed_at` set).

## Indexes and constraints

| Query | Index or constraint |
| --- | --- |
| Feed page | `feed_entries` primary key `(user_id, post_id)`; `posts_pending` for the still-pending branch; `posts_author_live` for author pages |
| Likes | Unique `(post_id, user_id)`; `likes_post_recent` for who-liked lists, `likes_user`; counters `CHECK (>= 0)` |
| Follows | Primary key `(follower_id, followee_id)`; `follows_followee` and `follows_followee_recent` for follower lists and fan-out chunks |
| Search | `search_words_word` and `search_keys_key` (`text_pattern_ops`) for prefixes and one-letter typos, kept by a trigger |
| Comments | `comments_post (post_id, id DESC)` |
| Notifications | `notification_groups_list` for the list, `notification_groups_post` for a post's groups |
| Jobs | Unique `dedupe_key`; `outbox_open` partial index on unfinished rows |

## Decisions

Assumptions the assignment left open. The full table with all numbered items is in [plan.md](plan.md#3-assumptions-all-go-to-readme--decisions).

| Topic | Decision |
| --- | --- |
| "200 readers at once" | 200 open keep-alive clients, one request per second each, no synchronized start |
| Blocked or invisible objects | `404 NOT_FOUND`, identical to a missing one |
| Private accounts in search | The profile header is findable, the posts are not |
| Going private | Current followers stay approved; going public approves pending requests |
| New follow | The latest 100 old posts appear at once, the rest by job; unfollow hides at once |
| Comments | Newest first, not editable |
| Notification groups | like and comment per post; follow per UTC day; own actions do not notify |
| Photos | WebP at 360 / 720 / 1280, no upscaling; a post may use only its owner's `ready` photos |
| Large pictures | JPEG up to 50 megapixels; HEIC up to 25 (`PHOTO_HEIC_MAX_PIXELS`, decoded by libheif in a process of its own); PNG and progressive JPEG up to 12.5 (`PHOTO_UNSHRINKABLE_MAX_PIXELS`), because they must be decoded whole. Larger ones are refused with `PHOTO_TOO_MANY_PIXELS` even under 10 MB, so a 48-megapixel HEIC is refused. Outside the worker image HEIC falls back to the wasm decoder and its 12.5-megapixel limit |
| Late commits | Post ids are time-ordered and taken under a short publish lock that lasts until the commit, so a post can never commit below the cursor of a feed that is being scrolled (no gaps). The publish transaction is a few statements; if a publisher stalls, the others wait at most 2 s and then get a retryable 503, and the stalled transaction is ended after 2 s |
| Redis down | Limiter falls back to a per-process counter (effective limit up to ×3); clients poll instead of receiving cross-copy events |
| Registration enumeration | `202` for new and existing e-mails with equal work; a register-then-login probe remains possible and is bounded by the limits |
| Access tokens | Live up to `ACCESS_TTL_SEC` (15 min) after logout; refresh reuse revokes the family |
| Request retries | nginx retries safe methods on another api copy; `POST` is never retried by nginx, so a person who repeats a comment after a 503 can post it twice |
| Direct access to an api container | The api believes `X-Forwarded-For` from its Docker network, which includes the host itself. No api port is published, so only somebody already on the host can use this |
| Storage credentials | The api and the worker use the MinIO root account of the stack |
| Very common search prefixes | A prefix shared by tens of thousands of people with the same name can take longer than the 30 ms budget, which the mixed search load of the benchmark meets |
| Hung Redis | The first requests wait for one command timeout before the breaker opens, so single likes can take longer than usual |
| Fixed subnets | Compose pins its networks, so a second compose project needs other `EDGE_SUBNET`/`BACKEND_SUBNET` values |

## Budgets

Two sets of figures. On Docker Desktop for Linux (4 CPUs, 8 GB), which is what the assignment names, after O10. No single full run exists there: 1 to 5 are from one run, 7 and 9 from partial runs, and 6, 8 and 10 were not run.

| Process | Docker Desktop | Budget | Result |
| --- | --- | --- | --- |
| Test data | 33.7 to 56.4 s in three runs, 804 MB | 60 s, 1 GB | pass, narrowly: the final flush takes 4 to 18 s depending on the disk |
| 1, 2 feed | 6.4 / 41.4 ms | 50 ms | pass |
| 3 fan-out | 329 ms | 1 s | pass |
| 4 likes | 30.3 and 30.6 ms, 56 and 73 ms during the kill; no failed request, exact count | 30 ms | **miss**, by under 1 ms when steady |
| 5 notifications | 1 group, 1,207 ms smallest gap | 1 group, 1 s | pass |
| 7 photos | 4.4 s, 282 MB | 3 s, 300 MB | **miss** |
| 9 Redis loss | no failed or wrong answer; feed 132 ms without Redis; afterwards feed 135 and likes 374 ms | 200 ms; then 50 and 30 ms | **miss** after recovery |

- **4 and 9:** not reached, and not shown to be out of reach. Measured in process 4: the load generator runs 2 ms late at p95, so it is not the cause; one batch of likes takes about 5 ms in Postgres, 12 to 18 ms at p95; the event loop of an API copy is 4 to 5 ms late at p95. With the batch window of 8 ms that explains most of the figure, and the part between nginx and the API is not measured yet. In a CPU profile of one copy (with the profiler on) socket writes took 17 % of the busy time, garbage collection 10 %, Express and its router 9 %, Nest and RxJS 9 %, the Redis client 7 %.
- **7:** 200 MB sent by a bare TCP client into the virtual machine, without any of our code, takes 2.3 to 2.6 s here. Rendering needs 5.1 s of CPU for 20 photos, 1.3 s on all four. The two do not fit into 3 s one after the other, and overlapping them brought nothing.

On Docker Engine, before O10 (CPU turbo off and no heat throttling). Processes 1–3, 5–8 and 10 are from the O9 run, which differs from the settings of that time only in the like window.

| Process | p95 | Budget | Result |
| --- | --- | --- | --- |
| 1, 2 feed | 8.9 / 14.4 ms | 50 ms | pass |
| 3 fan-out | 317 ms | 1 s | pass |
| 4 likes | 32.9 ms, 488 ms during the kill (O6 run) | 30 ms | **miss** |
| 5 notifications | 1 group, 1,004.6 ms smallest gap | 1 group, 1 s | pass |
| 6 search | 23.8 ms | 30 ms | pass |
| 7 photos | 2.5 s, 282 MB | 3 s, 300 MB | pass for baseline JPEG; 12 MP HEIC takes 12.7 s (see O7) |
| 8 export | feed grows 10.8 %, 129 MB | 20 %, 200 MB | pass |
| 9 Redis loss | feed 40.9 ms without Redis, no wrong answer; afterwards feed 57.7 and likes 108.5 ms (O6 run) | 200 ms; then 50 and 30 ms | **miss** after recovery |
| 10 web | Lighthouse 98, 164 KB, 258 nodes | 90, 170 KB, 1,500 | pass |

In process 9 the feed and like loads run together, and the feed is already over 50 ms before Redis is touched, so the limit there is CPU rather than the recovery.

Not done: the security mutation check and the 15 acceptance checks as a block. In the journal, O3 bundles several changes, the load generator and bench data were adjusted after the baseline, and process 1 is paced at one request per second per reader.

## Platforms

The containers are Linux everywhere, but Docker Desktop runs them in a virtual machine: requests pass its port forwarding, and every commit waits for its virtual disk. The benchmark figures before O10 come from Docker Engine on Linux and do not carry over. O10 was measured on Docker Desktop for Linux limited to 4 CPUs and 8 GB.

Not checked on macOS: the test suites. Most integration and adversarial tests give every client its own loopback address (`127.x.y.z`), which Linux accepts and macOS does not, so they are expected to fail there. `pnpm bench` runs there without pinning (`taskset`) and without waiting for the CPU to cool.

## Demo logins

Password for every account: the `SEED_PASSWORD` value in `.env` (`demo-password-123` in `.env.example`).

| Email | Nick | Notes |
| --- | --- | --- |
| user01@example.com | anna | follows the most people |
| user02@example.com | boris | has blocked `vera` |
| user07@example.com | zhanna | private account |
| user03@example.com … user50@example.com | see seed | every 7th account is private |

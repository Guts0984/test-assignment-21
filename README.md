# Social feed

> Built and verified on Linux only. The assignment also asks for macOS (Docker Desktop); macOS was intentionally not targeted or tested, because the reviewer runs Linux.

Work in progress: see [plan.md](plan.md).

## Run

Requirements: Linux, Docker with Compose v2.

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
- **Outcome: cut from 6.6 s to 4.6 s, still over the 3 s budget.** Going further is a lot of work
  for little gain, so we decided to move on with 4.6 s. The figure is for one kind of file, a
  12-megapixel JPEG; larger pictures and HEIC cost more time and memory.

<!-- journal: before=baseline after=o5-photos processes=7 -->

| # | Figure | Before | After |
| --- | --- | --- | --- |
| 7 | p50 / p95 ms, result | 5210.6 / 6581.6 / FAIL | 3475.7 / 4588.3 / FAIL |
| 7 | slowest ready ms | 6651.4 | 4643.3 |
| 7 | worker peak MB | 284.9 | 280.2 |
| 7 | failed | 0 | 0 |

## Demo logins

Password for every account: the `SEED_PASSWORD` value in `.env` (`demo-password-123` in `.env.example`).

| Email | Nick | Notes |
| --- | --- | --- |
| user01@example.com | anna | follows the most people |
| user02@example.com | boris | has blocked `vera` |
| user07@example.com | zhanna | private account |
| user03@example.com … user50@example.com | see seed | every 7th account is private |

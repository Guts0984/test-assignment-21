import { rows } from '@app/db';
import { DATA } from '../config';
import type { Context } from '../context';
import { openLoop } from '../load/drivers';
import { parse, send } from '../load/http';
import { summary } from '../load/stats';
import type { Result } from '../report/report';
import { drained, readerTokens, timing } from './shared';

const RATE = 50;
const BUDGET_MS = 30;
/** Letters the generated words never contain, so a typo is always a typo. */
const ALPHABET = 'qwxj';

type Query = { q: string; expect: number | undefined };

/** Replaces, drops or adds one letter past the first. */
const typo = (word: string, seed: number): string => {
  const at = 1 + (seed % (word.length - 1));
  const letter = ALPHABET.charAt(seed % ALPHABET.length);
  const kind = seed % 3;
  if (kind === 0) return word.slice(0, at) + letter + word.slice(at + 1);
  if (kind === 1) return word.slice(0, at) + word.slice(at + 1);
  return word.slice(0, at) + letter + word.slice(at);
};

/**
 * Prefixes as they are typed and words with one wrong letter. Where the text identifies one
 * person, that person must be among the answers.
 */
const queries = async (context: Context): Promise<Query[]> => {
  const people = await rows<{ id: number; username: string; surname: string }>(
    context.db.pool,
    `SELECT id, split_part(username, '_', 1) AS username, split_part(name, ' ', 2) AS surname
     FROM users WHERE id >= $1 ORDER BY md5(id::text) LIMIT 400`,
    [DATA.crowdFirst],
  );
  return people.flatMap(({ id, username, surname }, i): Query[] => [
    { q: username.slice(0, 2 + (i % 3)), expect: undefined },
    // Ten people share the first part of the nick, so all ten answers are them.
    { q: username, expect: i % 2 ? id : undefined },
    { q: typo(username, i), expect: undefined },
    { q: surname.toLowerCase(), expect: id },
    { q: typo(surname.toLowerCase(), i + 1), expect: id },
  ]);
};

export const p06 = async (context: Context): Promise<Result> => {
  await drained(context);
  const tokens = await readerTokens(context);
  const list = await queries(context);
  let notFound = 0;
  let empty = 0;
  const fire = async (index: number) => {
    const query = list[index % list.length];
    if (!query) return false;
    const reply = await send({
      port: context.port,
      method: 'GET',
      path: `/api/search/users?q=${encodeURIComponent(query.q)}`,
      token: tokens[index % tokens.length] ?? '',
    });
    if (reply.status !== 200) return false;
    const { items } = parse<{ items: { id: number }[] }>(reply);
    if (items.length === 0) empty += 1;
    if (query.expect !== undefined && !items.some((u) => u.id === query.expect)) notFound += 1;
    return true;
  };
  await openLoop({ rate: RATE, durationMs: 5_000, fire });
  notFound = 0;
  empty = 0;
  const samples = await openLoop({ rate: RATE, durationMs: 30_000, fire });
  const { p50, p95 } = summary(samples.map((s) => s.ms));
  const failed = samples.filter((s) => !s.ok).length;
  return {
    id: '6',
    name: 'People search, 50 rps, prefixes and one-letter typos',
    p50,
    p95,
    budget: `p95 < ${BUDGET_MS} ms`,
    pass: p95 < BUDGET_MS && failed === 0 && notFound === 0,
    details: {
      ...timing('search', samples),
      'expected person missing': notFound,
      'empty answers': empty,
    },
  };
};

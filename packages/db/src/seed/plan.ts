/** Pure description of the demo data: the same input always gives the same data set. */
export type SeedPlan = ReturnType<typeof buildSeedPlan>;

const NAMES = [
  ['anna', 'Anna Smith'],
  ['boris', 'Boris Johnson'],
  ['vera', 'Vera Clark'],
  ['gleb', 'Glen Parker'],
  ['dasha', 'Dasha Brooks'],
  ['egor', 'Egor Lewis'],
  ['zhanna', 'Jane Cooper'],
  ['zakhar', 'Zach Newman'],
  ['inna', 'Inna Frost'],
  ['kirill', 'Kirill Peters'],
  ['lena', 'Lena Wolfe'],
  ['maxim', 'Max Sullivan'],
  ['nina', 'Nina Wells'],
  ['oleg', 'Oliver Hayes'],
  ['polina', 'Polina Pavlov'],
  ['roman', 'Roman Seymour'],
  ['sofia', 'Sofia Dover'],
  ['timur', 'Tim Winter'],
  ['uliana', 'Uliana Banks'],
  ['fedor', 'Fred Sparrow'],
  ['galina', 'Gail Foster'],
  ['denis', 'Dennis Michaels'],
  ['elena', 'Elena Bell'],
  ['ilya', 'Ilya Taylor'],
  ['ksenia', 'Ksenia White'],
  ['leonid', 'Leo Carter'],
  ['maria', 'Maria Eagle'],
  ['nikita', 'Nick Fowler'],
  ['olga', 'Olga Mason'],
  ['pavel', 'Paul Andrews'],
  ['rita', 'Rita Smythe'],
  ['sergey', 'Sergey Ellis'],
  ['tanya', 'Tanya Goose'],
  ['stepan', 'Stephen Tate'],
  ['yulia', 'Julia Curtis'],
  ['yakov', 'Jacob Ramsey'],
  ['alisa', 'Alice Hart'],
  ['artem', 'Arthur Alexander'],
  ['varvara', 'Barbara Stevens'],
  ['vadim', 'Vadim York'],
  ['diana', 'Diana Magpie'],
  ['georgy', 'George Sergeant'],
  ['eva', 'Eve Roman'],
  ['matvey', 'Matthew Zachary'],
  ['kira', 'Kira Boris'],
  ['mark', 'Mark King'],
  ['milana', 'Milana Gray'],
  ['petr', 'Peter Page'],
  ['yana', 'Yana Gregory'],
  ['lev', 'Lev Lazarus'],
] as const;

const PHRASES = [
  'Morning coffee and silence.',
  'A walk along the river.',
  'The weekend at last!',
  'The new recipe worked on the first try.',
  'The sunset is special tonight.',
  'Finished the book and cannot stop thinking about it.',
  'First snow of the year.',
  'Workout done.',
  'The cat has taken the keyboard again.',
  'On the road.',
] as const;

/** mulberry32: small seeded generator so the demo data is reproducible. */
const random = (seed: number) => {
  let state = seed >>> 0;
  return (below: number) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * below);
  };
};

export const SEED_USER_COUNT = NAMES.length;
export const SEED_POST_COUNT = 500;
export const seedEmail = (index: number): string =>
  `user${String(index + 1).padStart(2, '0')}@example.com`;

/** Users are referred to by their index; every 7th account is private. */
export const buildSeedPlan = () => {
  const rand = random(21);
  const users = NAMES.map(([username, name], index) => ({
    email: seedEmail(index),
    username,
    name,
    bio: index % 3 === 0 ? 'Demo account' : '',
    isPrivate: index % 7 === 6,
  }));
  const blocks = [
    [1, 2],
    [10, 0],
    [20, 33],
  ] as const;
  const blocked = (a: number, b: number) =>
    blocks.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  const follows: (readonly [number, number])[] = [];
  const requests: (readonly [number, number])[] = [];
  users.forEach((_, follower) => {
    users.forEach((target, followee) => {
      if (follower === followee || blocked(follower, followee)) return;
      // Everyone sees plenty of content; the first demo user follows the widest circle.
      if (rand(100) >= (follower === 0 ? 70 : 24)) return;
      if (target.isPrivate && rand(100) < 25) requests.push([follower, followee]);
      else follows.push([follower, followee]);
    });
  });
  const followed = new Set(follows.map(([a, b]) => `${a}:${b}`));
  const canSee = (viewer: number, author: number) =>
    viewer === author ||
    (!blocked(viewer, author) &&
      (!users[author]?.isPrivate || followed.has(`${viewer}:${author}`)));
  const posts = Array.from({ length: SEED_POST_COUNT }, (_, index) => {
    const author = index % users.length;
    const audience = users.map((__, i) => i).filter((i) => i !== author && canSee(i, author));
    const likers = audience.filter(() => rand(100) < 18);
    const commenters = audience.filter(() => rand(100) < 4);
    return {
      author,
      text: `${PHRASES[rand(PHRASES.length)] ?? ''} #${index + 1}`,
      /** Minutes before the seeding moment; later index = newer. */
      ageMinutes: (SEED_POST_COUNT - index) * 83 + rand(60),
      likers,
      comments: commenters.map((user) => ({
        user,
        text: PHRASES[rand(PHRASES.length)] ?? 'Great!',
      })),
    };
  });
  return { users, blocks, follows, requests, posts } as const;
};

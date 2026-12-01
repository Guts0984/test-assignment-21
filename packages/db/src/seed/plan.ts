/** Pure description of the demo data: the same input always gives the same data set. */
export type SeedPlan = ReturnType<typeof buildSeedPlan>;

const NAMES = [
  ['anna', 'Аня Смирнова'],
  ['boris', 'Борис Иванов'],
  ['vera', 'Вера Кузнецова'],
  ['gleb', 'Глеб Попов'],
  ['dasha', 'Даша Соколова'],
  ['egor', 'Егор Лебедев'],
  ['zhanna', 'Жанна Козлова'],
  ['zakhar', 'Захар Новиков'],
  ['inna', 'Инна Морозова'],
  ['kirill', 'Кирилл Петров'],
  ['lena', 'Лена Волкова'],
  ['maxim', 'Максим Соловьёв'],
  ['nina', 'Нина Васильева'],
  ['oleg', 'Олег Зайцев'],
  ['polina', 'Полина Павлова'],
  ['roman', 'Роман Семёнов'],
  ['sofia', 'София Голубева'],
  ['timur', 'Тимур Виноградов'],
  ['uliana', 'Ульяна Богданова'],
  ['fedor', 'Фёдор Воробьёв'],
  ['galina', 'Галина Фёдорова'],
  ['denis', 'Денис Михайлов'],
  ['elena', 'Елена Беляева'],
  ['ilya', 'Илья Тарасов'],
  ['ksenia', 'Ксения Белова'],
  ['leonid', 'Леонид Комаров'],
  ['maria', 'Мария Орлова'],
  ['nikita', 'Никита Киселёв'],
  ['olga', 'Ольга Макарова'],
  ['pavel', 'Павел Андреев'],
  ['rita', 'Рита Ковалёва'],
  ['sergey', 'Сергей Ильин'],
  ['tanya', 'Таня Гусева'],
  ['stepan', 'Степан Титов'],
  ['yulia', 'Юлия Кудрявцева'],
  ['yakov', 'Яков Баранов'],
  ['alisa', 'Алиса Куликова'],
  ['artem', 'Артём Алексеев'],
  ['varvara', 'Варвара Степанова'],
  ['vadim', 'Вадим Яковлев'],
  ['diana', 'Диана Сорокина'],
  ['georgy', 'Георгий Сергеев'],
  ['eva', 'Ева Романова'],
  ['matvey', 'Матвей Захаров'],
  ['kira', 'Кира Борисова'],
  ['mark', 'Марк Королёв'],
  ['milana', 'Милана Герасимова'],
  ['petr', 'Пётр Пономарёв'],
  ['yana', 'Яна Григорьева'],
  ['lev', 'Лев Лазарев'],
] as const;

const PHRASES = [
  'Утренний кофе и тишина.',
  'Прогулка по набережной.',
  'Наконец-то выходные!',
  'Новый рецепт получился с первого раза.',
  'Закат сегодня особенный.',
  'Дочитал книгу и не могу перестать думать о ней.',
  'Первый снег в этом году.',
  'Тренировка окончена.',
  'Кот снова занял клавиатуру.',
  'В дороге.',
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
    bio: index % 3 === 0 ? 'Демо-аккаунт' : '',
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
        text: PHRASES[rand(PHRASES.length)] ?? 'Здорово!',
      })),
    };
  });
  return { users, blocks, follows, requests, posts } as const;
};

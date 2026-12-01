const rules = new Intl.PluralRules('ru-RU');
const numbers = new Intl.NumberFormat('ru-RU');

/** Forms for 1, 2 and 5: «пост», «поста», «постов». */
export type Forms = readonly [one: string, few: string, many: string];

export const plural = (count: number, [one, few, many]: Forms): string => {
  const rule = rules.select(count);
  if (rule === 'one') return one;
  return rule === 'few' ? few : many;
};

/** «1 240», grouped as Russian groups digits. */
export const formatNumber = (count: number): string => numbers.format(count);

export const countOf = (count: number, forms: Forms): string =>
  `${formatNumber(count)} ${plural(count, forms)}`;

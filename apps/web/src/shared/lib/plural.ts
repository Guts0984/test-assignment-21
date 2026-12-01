const rules = new Intl.PluralRules('en-US');
const numbers = new Intl.NumberFormat('en-US');

/** Forms for one and for many: "post", "posts". */
export type Forms = readonly [one: string, many: string];

export const plural = (count: number, [one, many]: Forms): string =>
  rules.select(count) === 'one' ? one : many;

/** "1,240", with grouped digits. */
export const formatNumber = (count: number): string => numbers.format(count);

export const countOf = (count: number, forms: Forms): string =>
  `${formatNumber(count)} ${plural(count, forms)}`;

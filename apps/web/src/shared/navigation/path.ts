import { usePathname } from 'next/navigation';

/** Next types the path as nullable only once its generated types exist, so settle it here. */
const orEmpty = (path: string | null): string => path ?? '';

export const usePath = (): string => orEmpty(usePathname());

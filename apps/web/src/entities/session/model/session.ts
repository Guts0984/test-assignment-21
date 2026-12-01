import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/shared/api';

export const meKey = ['me'] as const;

export const useMe = () =>
  useQuery({
    queryKey: meKey,
    queryFn: () => unwrap(api.GET('/api/auth/me')),
    staleTime: 5 * 60_000,
    retry: false,
  });

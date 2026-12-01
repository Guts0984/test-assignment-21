'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useRealtime } from '@/features/realtime';
import { ApiError } from '@/shared/api';
import { usePath } from '@/shared/navigation';

const SIGNED_OUT = ['/login', '/register'];

const Realtime = () => {
  useRealtime(!SIGNED_OUT.includes(usePath()));
  return null;
};

const createClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        // A coded 4xx answer will not change by asking again.
        retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status < 500),
        refetchOnWindowFocus: false,
      },
    },
  });

export const Providers = ({ children }: { readonly children: ReactNode }) => {
  const [client] = useState(createClient);
  return (
    <QueryClientProvider client={client}>
      <Realtime />
      {children}
    </QueryClientProvider>
  );
};

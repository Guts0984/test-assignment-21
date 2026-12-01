'use client';

import { api } from '@/shared/api';
import { Button } from '@/shared/ui';

export const LogoutButton = () => (
  <Button
    variant="secondary"
    onClick={() => {
      void api.POST('/api/auth/logout').finally(() => {
        // A full load drops every cached answer of this account.
        window.location.assign('/login');
      });
    }}
  >
    Log out
  </Button>
);

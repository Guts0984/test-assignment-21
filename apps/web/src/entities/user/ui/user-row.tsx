import Link from 'next/link';
import type { ReactNode } from 'react';
import type { UserSummary } from '@/shared/api';
import { Avatar } from './avatar';

export const UserRow = ({
  user,
  children,
}: {
  readonly user: UserSummary;
  readonly children?: ReactNode;
}) => (
  <div className="flex items-center gap-3 py-2">
    <Link href={`/u/${user.username}`} className="flex min-w-0 flex-1 items-center gap-3">
      <Avatar user={user} />
      <span className="min-w-0">
        <span className="block truncate font-medium">{user.name}</span>
        <span className="block truncate text-sm text-neutral-500">@{user.username}</span>
      </span>
    </Link>
    {children}
  </div>
);

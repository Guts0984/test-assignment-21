'use client';

import { useMe } from '@/entities/session';
import { BlockedUsers } from '@/features/blocked-users';
import { ProfileForm } from '@/features/edit-profile';
import { ExportPanel } from '@/features/export-data';
import { FollowRequests } from '@/features/follow-requests';
import { LogoutButton } from '@/features/logout';

export const SettingsPage = () => {
  const me = useMe().data;
  return (
    <div className="flex flex-col gap-8 py-4">
      <h1 className="text-2xl font-bold">Настройки</h1>
      {me && <ProfileForm me={me} />}
      <FollowRequests />
      <BlockedUsers />
      <ExportPanel />
      <LogoutButton />
    </div>
  );
};

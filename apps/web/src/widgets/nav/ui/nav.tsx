'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useMe } from '@/entities/session';
import { api, unwrap } from '@/shared/api';
import { formatNumber } from '@/shared/lib';
import { usePath } from '@/shared/navigation';

const SIGNED_OUT = ['/login', '/register'];

const useUnread = (enabled: boolean) =>
  useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: () => unwrap(api.GET('/api/notifications/unread-count')),
    enabled,
  }).data?.count ?? 0;

const Bar = () => {
  const path = usePath();
  const me = useMe().data;
  const unread = useUnread(me !== undefined);
  const links = [
    { href: '/', label: 'Лента', icon: '🏠' },
    { href: '/search', label: 'Поиск', icon: '🔍' },
    { href: '/compose', label: 'Новый', icon: '➕' },
    { href: '/notifications', label: 'События', icon: '🔔' },
    { href: me ? `/u/${me.username}` : '/settings', label: 'Профиль', icon: '👤' },
  ];
  return (
    <nav
      aria-label="Разделы"
      className="fixed inset-x-0 bottom-0 z-10 border-t border-neutral-200 bg-white"
    >
      <ul className="mx-auto flex max-w-[632px] justify-around">
        {links.map((link) => (
          <li key={link.label} className="flex-1">
            <Link
              href={link.href}
              prefetch={false}
              aria-current={path === link.href ? 'page' : undefined}
              className="relative flex min-h-14 flex-col items-center justify-center text-xs aria-[current=page]:font-bold"
            >
              <span aria-hidden className="text-lg">
                {link.icon}
              </span>
              {link.label}
              {link.href === '/notifications' && unread > 0 && (
                <span
                  data-testid="unread-badge"
                  className="absolute top-1 left-1/2 ml-2 min-w-5 rounded-full bg-red-700 px-1 text-center text-white"
                >
                  {formatNumber(unread)}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
};

export const Nav = () => (SIGNED_OUT.includes(usePath()) ? null : <Bar />);

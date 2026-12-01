'use client';

import { STATE_POLL_MS } from '@app/shared/limits';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { profilePostsKey } from '@/entities/post';
import { Avatar } from '@/entities/user';
import { BlockButton, FollowButton } from '@/features/follow-user';
import { api, ApiError, unwrap, type Profile } from '@/shared/api';
import { countOf } from '@/shared/lib';
import { PostList } from '@/widgets/feed';
import { PostItem } from '@/widgets/post';

const Header = ({ profile }: { readonly profile: Profile }) => (
  <header className="flex flex-col gap-3 border-b border-neutral-200 py-4">
    <div className="flex items-center gap-4">
      <Avatar user={profile} size={72} />
      <div className="min-w-0">
        <h1 className="truncate text-xl font-bold">{profile.name}</h1>
        <p className="truncate text-neutral-600">
          @{profile.username}
          {profile.isPrivate && ' · закрытый'}
          {profile.followsYou && ' · подписан(а) на вас'}
        </p>
      </div>
    </div>
    {profile.bio && <p className="break-words whitespace-pre-wrap">{profile.bio}</p>}
    <p className="text-sm">
      <span data-testid="follower-count">
        {countOf(profile.followerCount, ['подписчик', 'подписчика', 'подписчиков'])}
      </span>
      {' · '}
      {countOf(profile.followingCount, ['подписка', 'подписки', 'подписок'])}
    </p>
    <div className="flex gap-2">
      {profile.isSelf ? (
        <Link href="/settings" className="inline-flex min-h-10 items-center underline">
          Настройки и мои данные
        </Link>
      ) : (
        <>
          <FollowButton profile={profile} />
          <BlockButton userId={profile.id} />
        </>
      )}
    </div>
  </header>
);

const Posts = ({ profile }: { readonly profile: Profile }) => {
  const router = useRouter();
  const { username } = profile;
  const list = useInfiniteQuery({
    queryKey: profilePostsKey(username),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/users/{username}/posts', {
          params: { path: { username }, query: pageParam ? { cursor: pageParam } : {} },
        }),
      ),
    initialPageParam: '',
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const posts = list.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <>
      <PostList
        listKey={`profile:${username}`}
        posts={posts}
        render={(post, index) => (
          <PostItem
            post={post}
            eager={index === 0}
            onOpen={(id) => {
              router.push(`/p/${id}`);
            }}
          />
        )}
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
        }}
      />
      {list.data && posts.length === 0 && (
        <p className="py-8 text-center text-neutral-600">Постов пока нет</p>
      )}
    </>
  );
};

export const ProfilePage = ({ username }: { readonly username: string }) => {
  const { data, error } = useQuery({
    queryKey: ['profile', username],
    queryFn: () => unwrap(api.GET('/api/users/{username}', { params: { path: { username } } })),
    // A block or a closing account takes effect on an open profile within two seconds.
    refetchInterval: STATE_POLL_MS,
  });
  if (error instanceof ApiError && error.status < 500) {
    return <p className="py-10 text-center text-neutral-600">Профиль недоступен</p>;
  }
  if (!data) return <p className="py-10 text-center text-neutral-600">Загрузка…</p>;
  const closed = data.isPrivate && !data.isSelf && data.followState !== 'following';
  return (
    <>
      <Header profile={data} />
      {closed ? (
        <p data-testid="private-notice" className="py-8 text-center text-neutral-600">
          Это закрытый аккаунт. Посты видят только одобренные подписчики.
        </p>
      ) : (
        <Posts profile={data} />
      )}
    </>
  );
};

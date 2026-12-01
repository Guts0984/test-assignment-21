'use client';

import { useWindowVirtualizer, type VirtualItem } from '@tanstack/react-virtual';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { onScreen } from '@/features/realtime';
import type { PostCard } from '@/shared/api';

const ESTIMATED_CARD_PX = 420;
/** Load the next page when this many posts are left below the screen. */
const PREFETCH_AT = 8;

type Saved = { offset: number; measured: VirtualItem[] };
/** Where each list was left, so that coming back puts the reader in the same place. */
const saved = new Map<string, Saved>();

type Props = {
  readonly listKey: string;
  readonly posts: readonly PostCard[];
  readonly render: (post: PostCard, index: number) => ReactNode;
  readonly onEndReached: () => void;
};

/** Keeps only the posts near the screen in the document, however far the reader scrolls. */
export const PostList = ({ listKey, posts, render, onEndReached }: Props) => {
  const container = useRef<HTMLDivElement>(null);
  const [restore] = useState(() => saved.get(listKey));
  const [offsetTop, setOffsetTop] = useState(0);
  const virtualizer = useWindowVirtualizer({
    count: posts.length,
    estimateSize: () => ESTIMATED_CARD_PX,
    getItemKey: (index) => posts[index]?.id ?? index,
    overscan: 3,
    scrollMargin: offsetTop,
    ...(restore
      ? { initialOffset: restore.offset, initialMeasurementsCache: restore.measured }
      : {}),
    // The server renders the first screen of posts, so the first paint shows them.
    initialRect: { width: 600, height: 900 },
  });
  const items = virtualizer.getVirtualItems();

  useLayoutEffect(() => {
    setOffsetTop(container.current?.offsetTop ?? 0);
    if (restore) window.scrollTo({ top: restore.offset });
  }, [restore]);

  useEffect(() => {
    const remember = () => {
      saved.set(listKey, { offset: window.scrollY, measured: virtualizer.measurementsCache });
    };
    window.addEventListener('scroll', remember, { passive: true });
    return () => {
      window.removeEventListener('scroll', remember);
    };
  }, [listKey, virtualizer]);

  const lastIndex = items.at(-1)?.index ?? 0;
  useEffect(() => {
    if (posts.length > 0 && lastIndex >= posts.length - PREFETCH_AT) onEndReached();
  }, [lastIndex, posts.length, onEndReached]);

  const shown = items.flatMap((item) => posts[item.index]?.id ?? []).join();
  useEffect(() => {
    onScreen.set(shown ? shown.split(',') : []);
    return () => {
      onScreen.set([]);
    };
  }, [shown]);

  return (
    <div ref={container} className="relative" style={{ height: virtualizer.getTotalSize() }}>
      {items.map((item) => {
        const post = posts[item.index];
        return (
          post && (
            <div
              key={item.key}
              ref={virtualizer.measureElement}
              data-index={item.index}
              className="absolute top-0 left-0 w-full border-b border-neutral-200"
              style={{
                transform: `translateY(${item.start - virtualizer.options.scrollMargin}px)`,
              }}
            >
              {render(post, item.index)}
            </div>
          )
        );
      })}
    </div>
  );
};

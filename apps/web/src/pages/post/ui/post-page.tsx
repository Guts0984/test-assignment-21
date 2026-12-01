'use client';

import Link from 'next/link';
import { PostDetails } from '@/widgets/post-details';

export const PostPage = ({ id }: { readonly id: string }) => (
  <div className="pt-3">
    <h1 className="sr-only">Post</h1>
    <Link href="/" className="inline-flex min-h-10 items-center text-sm underline">
      ← To the feed
    </Link>
    <PostDetails id={id} />
  </div>
);
